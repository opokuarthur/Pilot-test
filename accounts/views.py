from django.contrib.auth import login
from django.contrib.auth import views as auth
from django.db import IntegrityError, transaction
from django.shortcuts import redirect, render
from django.views.decorators.csrf import csrf_exempt

from . import limits
from .forms import SignUpForm
from .models import clean_email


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
            return redirect("store_create")
    return render(request, "accounts/signup.html", {"form": form})


@csrf_exempt  # The front page of the customer site sends people here too. This only shows a form and saves nothing.
def start(request):
    """The sign up page, with the email typed on the front page already filled in."""
    if request.method != "POST" or request.user.is_authenticated:
        return redirect("signup")
    form = SignUpForm(initial={"email": request.POST.get("email", "")[:254]})
    return render(request, "accounts/signup.html", {"form": form})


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
        limits.forget_login(self.user.email, limits.visitor_ip(self.request))  # So they can log in straight away.
        return response
