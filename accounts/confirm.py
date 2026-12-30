"""
Checks that an email address really belongs to the vendor who typed it.

We email a signed link. Nothing is saved for it: the signature proves we made it, for that account and
that address. So changing the address makes earlier links useless.
"""

from datetime import timedelta

from django.core import signing
from django.core.mail import send_mail
from django.db import transaction
from django.template.loader import render_to_string
from django.urls import reverse

from config.sites import vendor_link

from .limits import HOUR, allow
from .models import User

LASTS = timedelta(days=3)
SALT = "accounts.confirm"


def make_link(user):
    token = signing.dumps([user.pk, user.email], salt=SALT)
    return vendor_link(reverse("email_confirm", args=[token]))


def find_user(token):
    """Whose link this is, or None if it's too old, changed, or for an address they no longer use."""
    try:
        pk, email = signing.loads(token, salt=SALT, max_age=LASTS)
    except signing.BadSignature:  # Too old counts as this too.
        return None
    return User.objects.filter(pk=pk, email=email, is_active=True).first()


def send_link(user):
    """Returns False if they've had several already. The address may be a stranger's, so we never send many."""
    if not (allow("confirm", user.email, most=3, within=HOUR) and allow("confirm by", user.pk, most=6, within=HOUR)):
        return False
    words = render_to_string("accounts/confirm_email.txt", {"link": make_link(user), "email": user.email})
    # A problem with the email must never stop someone from signing up. They can ask for it again.
    transaction.on_commit(
        lambda: send_mail("Confirm your email for TapnBuy", words, None, [user.email], fail_silently=True), robust=True
    )
    return True
