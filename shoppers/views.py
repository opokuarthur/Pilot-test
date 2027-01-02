"""A customer's own account, on the customer site. See signin.py for how signing in works."""

from django.contrib import messages
from django.shortcuts import redirect, render
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from accounts.forms import CodeForm
from accounts.limits import visitor_ip

from . import signin
from .forms import DetailsForm, EmailForm


def _where_next(request):
    """Back to the page they came from, but never to another website."""
    url = request.session.pop("after_sign_in", "")
    return url if url.startswith("/") and url_has_allowed_host_and_scheme(url, allowed_hosts=None) else "all_orders"


@never_cache
def sign_in(request):
    if signin.find_shopper(request):
        return redirect("shopper_account")
    form = EmailForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        problem = signin.send_code(request, form.cleaned_data["email"], visitor_ip(request))
        if not problem:
            request.session["after_sign_in"] = request.GET.get("next", "")[:500]
            return redirect("shopper_code")
        form.add_error(None, problem)
    return render(request, "shoppers/sign_in.html", {"form": form})


@never_cache
def code(request):
    if signin.find_shopper(request):
        return redirect("shopper_account")
    email = signin.waiting_email(request)
    if email is None:
        messages.warning(request, "That code has run out. We'll send you a new one.")
        return redirect("shopper_sign_in")
    form = CodeForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        if signin.check_code(request, form.cleaned_data["code"]):
            return redirect(_where_next(request))
        if signin.waiting_email(request) is None:
            messages.warning(request, "That was too many wrong codes. Please ask for a new one.")
            return redirect("shopper_sign_in")
        form.add_error("code", "That isn't the code we sent. Check the newest email.")
    return render(request, "shoppers/code.html", {"form": form, "email": email})


@never_cache
def account(request):
    shopper = signin.find_shopper(request)
    if shopper is None:
        return redirect("shopper_sign_in")
    form = DetailsForm(request.POST or None, instance=shopper)
    if request.method == "POST" and form.is_valid():
        shopper.save(update_fields=["name", "phone", "address"])
        messages.success(request, "Your details are saved.")
        return redirect("shopper_account")
    return render(request, "shoppers/account.html", {"form": form, "email": shopper.email})


@require_POST
def sign_out(request):
    signin.sign_out(request)
    messages.success(request, "You're signed out. Nothing of yours is left on this phone.")
    return redirect("all_orders")


@never_cache
def delete(request):
    shopper = signin.find_shopper(request)
    if shopper is None:
        return redirect("shopper_sign_in")
    if request.method == "POST":
        signin.sign_out(request)
        shopper.delete()
        messages.success(request, "Your account is deleted.")
        return redirect("all_orders")
    return render(request, "shoppers/delete.html", {"email": shopper.email})
