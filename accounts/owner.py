"""
The second lock on TapnBuy's own pages: the admin, and the list of people who signed up.

Those pages open every shop, so a stolen password must not be enough. After logging in, the owner also types a code
from an app on their phone, such as Google Authenticator. The first time, this page connects the app.
"""

from base64 import b32encode

from django import forms
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.http import url_has_allowed_host_and_scheme, urlencode
from django.views.decorators.cache import never_cache
from django_otp import login as remember_check
from django_otp.plugins.otp_totp.models import TOTPDevice

from . import limits

PAGES = {"join_list", "join_download"}


class OwnerPages:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_view(self, request, view, args, kwargs):
        page = request.resolver_match
        ours = page.namespace.startswith("admin") and page.url_name not in ("login", "logout") or page.url_name in PAGES
        if ours and request.user.is_authenticated and request.user.is_staff and not request.user.is_verified():
            return redirect(f"{reverse('owner_check')}?{urlencode({'next': request.path})}")
        return None


class CodeForm(forms.Form):
    code = forms.RegexField(
        r"^\s*\d{3}\s*\d{3}\s*$", label="the 6 numbers in the app", error_messages={"invalid": "The code is 6 numbers."},
        widget=forms.TextInput(attrs={"inputmode": "numeric", "autocomplete": "one-time-code", "autofocus": True}),
    )  # fmt: skip


@never_cache
@login_required
def owner_check(request):
    if not request.user.is_staff:
        raise Http404
    device = TOTPDevice.objects.filter(user=request.user, confirmed=True).first()
    new = None if device else TOTPDevice.objects.get_or_create(user=request.user, confirmed=False)[0]
    form = CodeForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        code = "".join(form.cleaned_data["code"].split())
        if not limits.allow("owner code", request.user.pk, most=10, within=limits.HOUR):
            form.add_error("code", "Too many tries. Please wait an hour.")
        elif (device or new).verify_token(code):
            if new:
                new.confirmed = True
                new.save(update_fields=["confirmed"])
            remember_check(request, device or new)
            where = request.GET.get("next", "")
            return redirect(where if url_has_allowed_host_and_scheme(where, allowed_hosts=None) else "admin:index")
        else:
            form.add_error("code", "That isn't the code. Wait for the next one and try again.")
    key = b32encode(new.bin_key).decode() if new else ""
    context = {"form": form, "new": new, "key": " ".join(key[n : n + 4] for n in range(0, len(key), 4))}
    return render(request, "accounts/owner_check.html", context)
