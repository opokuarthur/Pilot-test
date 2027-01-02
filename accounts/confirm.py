"""
Checks that an email address really belongs to the vendor who typed it.

We email 6 numbers to type in. They wait in the session, scrambled, so they only work in the browser that asked.
The same email has a signed link, for someone reading it on another phone. Nothing is saved for the link: the
signature proves we made it, for that account and that address. So changing the address makes both useless.

Sellers can put this off for a week (see confirm_by in models.py), so it never gets in the way of opening a shop.
"""

import secrets
import time
from datetime import timedelta

from django.core import signing
from django.core.mail import send_mail
from django.db import transaction
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.crypto import constant_time_compare, salted_hmac

from config.sites import vendor_link

from .limits import HOUR, allow
from .models import User

LASTS = timedelta(days=3)
SALT = "accounts.confirm"
CODE_LASTS, TRIES = 30, 5  # Minutes, and wrong guesses for each code.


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


def _hash(user, code):
    return salted_hmac("accounts.confirm.code", f"{user.pk}\n{user.email}\n{code}", algorithm="sha256").hexdigest()


def send_code(request, user):
    """Returns False if they've had several already. The address may be a stranger's, so we never send many."""
    if not (allow("confirm", user.email, most=3, within=HOUR) and allow("confirm by", user.pk, most=6, within=HOUR)):
        return False
    code = f"{secrets.randbelow(1_000_000):06}"
    request.session["confirm"] = {"hash": _hash(user, code), "email": user.email, "until": time.time() + CODE_LASTS * 60}
    page = {"code": code, "minutes": CODE_LASTS, "link": make_link(user), "email": user.email}
    words = render_to_string("accounts/confirm_email.txt", page)
    # A problem with the email must never stop someone from signing up. They can ask for it again.
    transaction.on_commit(
        lambda: send_mail(f"{code} is your TapnBuy code", words, None, [user.email], fail_silently=True), robust=True
    )
    return True


def is_waiting(request):
    """Whether we've sent this person a code that could still work."""
    sent = request.session.get("confirm")
    return bool(sent and sent["until"] > time.time() and sent["email"] == request.user.email)


def check_code(request, typed):
    """Confirms their email if it's right. Counted in the database, so sending many guesses at once doesn't help."""
    if not is_waiting(request):
        return False
    sent = request.session["confirm"]["hash"]
    if not allow("confirm try", sent, most=TRIES, within=HOUR):
        del request.session["confirm"]  # Used up, so the page offers a new one.
        return False
    if not constant_time_compare(_hash(request.user, typed), sent):
        return False
    del request.session["confirm"]
    request.user.confirm_email()
    return True
