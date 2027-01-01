from django.contrib import messages
from django.contrib.auth import login, logout
from django.contrib.auth import views as auth
from django.contrib.auth.decorators import login_required
from django.db import IntegrityError, transaction
from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse_lazy
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from . import confirm, limits
from .forms import DeleteAccountForm, EmailChangeForm, NewPasswordForm, SignUpForm
from .models import User, clean_email


def signup(request):
    if request.user.is_authenticated:
        return redirect("dashboard")
    if request.method == "POST" and not limits.allow_signup(limits.visitor_ip(request)):
        form = SignUpForm(initial={"email": request.POST.get("email", "")[:254]})
        return render(request, "accounts/signup.html", {"form": form, "too_many": True}, status=429)
    form = SignUpForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        try:
            with transaction.atomic():
                user = form.save()
        except IntegrityError:  # A double tap: the first one made the account a moment ago.
            form.add_error("email", form.fields["email"].error_messages["unique"])
        else:
            login(request, user)
            confirm.send_link(user)
            return redirect("store_create")
    return render(request, "accounts/signup.html", {"form": form})


@csrf_exempt  # The front page of the customer site sends people here too. This only shows a form and saves nothing.
def start(request):
    """The sign up page, with the email typed on the front page already filled in."""
    if request.method != "POST" or request.user.is_authenticated:
        return redirect("signup")
    form = SignUpForm(initial={"email": request.POST.get("email", "")[:254]})
    return render(request, "accounts/signup.html", {"form": form})


@never_cache
def email_confirm(request, token):
    """
    Opening the link only asks. The button confirms, because some email services open every link by
    themselves to check it, and that would confirm an address nobody agreed to.
    """
    owner = confirm.find_user(token)
    if owner and request.method == "POST":
        owner.confirm_email()
    done = bool(owner and owner.email_confirmed_at)
    return render(request, "accounts/email_confirm.html", {"owner": owner, "done": done})


@require_POST
@login_required
def email_send(request):
    if not request.user.email_confirmed_at:
        if confirm.send_link(request.user):
            messages.success(request, f"We've sent a link to {request.user.email}. Check your spam folder too.")
        else:
            messages.warning(request, "We've sent several links already. Check your spam folder, or try again in an hour.")
    return redirect("dashboard")


@never_cache
@login_required
def email_change(request):
    """Only until the email is confirmed. After that, a stranger with an unlocked phone could take the account."""
    if request.user.email_confirmed_at:
        return redirect("dashboard")
    # A separate copy, so a refused email never shows up in the rest of the page.
    form = EmailChangeForm(request.POST or None, instance=User.objects.get(pk=request.user.pk), initial={"email": ""})
    if request.method == "POST" and form.is_valid():
        try:
            with transaction.atomic():
                user = form.save()
        except IntegrityError:
            form.add_error("email", form.fields["email"].error_messages["unique"])
        else:
            confirm.send_link(user)
            messages.success(request, f"Saved. We've sent a link to {user.email}. Open it to confirm.")
            return redirect("dashboard")
    return render(request, "accounts/email_change.html", {"form": form, "current": request.user.email})


class PasswordReset(auth.PasswordResetView):
    template_name = "accounts/password_reset.html"
    email_template_name = "accounts/password_reset_email.txt"
    subject_template_name = "accounts/password_reset_subject.txt"

    def form_valid(self, form):
        # We count every email typed, with or without an account, so this doesn't reveal who has one.
        if limits.allow_reset(clean_email(form.cleaned_data["email"]), limits.visitor_ip(self.request)):
            return super().form_valid(form)
        form.add_error(None, "You've asked for several links already. Check your inbox and spam, or try again in an hour.")
        return self.form_invalid(form)


class PasswordResetConfirm(auth.PasswordResetConfirmView):
    template_name = "accounts/password_reset_confirm.html"

    def form_valid(self, form):
        response = super().form_valid(form)
        self.user.confirm_email()  # They opened a link we sent there, which proves it too.
        limits.forget_login(self.user.email, limits.visitor_ip(self.request))  # So they can log in straight away.
        return response


@never_cache
@login_required
def login_details(request):
    return render(request, "accounts/login_details.html")


@method_decorator([never_cache, login_required], name="dispatch")
class PasswordChange(auth.PasswordChangeView):
    """Django logs out every other phone and computer when a password changes."""

    form_class = NewPasswordForm
    template_name = "accounts/password_change.html"
    success_url = reverse_lazy("login_details")

    def form_valid(self, form):
        messages.success(self.request, "Your password is changed. Every other phone and computer is logged out.")
        return super().form_valid(form)


@never_cache
@login_required
def account_delete(request):
    """The login, and the shop with everything in it."""
    from stores.models import Store
    from stores.services import delete_store

    if request.user.is_staff:  # Ours. It isn't a vendor's, so it's never closed from here.
        raise Http404
    store = Store.objects.filter(owner=request.user).first()
    form = DeleteAccountForm(request.user, request.POST or None)
    if request.method == "POST" and form.is_valid():
        user = User.objects.get(pk=request.user.pk)
        with transaction.atomic():
            if store:
                delete_store(store)
            user.delete()
        logout(request)
        messages.success(request, "Your account is deleted, with everything in it.")
        return redirect("login")
    unfinished = store.orders.filter(status__in=["new", "confirmed", "on_the_way"]).count() if store else 0
    return render(request, "accounts/account_delete.html", {"form": form, "shop": store, "unfinished": unfinished})
