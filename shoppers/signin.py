"""
Signing in with a code sent by email. There's no password to forget, reuse or steal.

The code waits in the visitor's own session, scrambled, so it only works in the browser that asked for it.
We say the same thing whether or not the email has an account.
"""

import secrets
import time

from django.core.mail import send_mail
from django.db import transaction
from django.middleware.csrf import rotate_token
from django.template.loader import render_to_string
from django.utils.crypto import constant_time_compare, salted_hmac

from accounts.limits import HOUR, MINUTE, allow

from .models import Shopper

LASTS, TRIES = 10, 5  # Minutes, and wrong guesses for each code.
YEAR = 365 * 24 * 60 * 60  # Seconds. Django's usual two weeks is too short for a basket or an order.


def find_shopper(request):
    """Who is signed in here, or None."""
    if not hasattr(request, "_shopper"):
        pk = request.session.get("shopper")
        request._shopper = Shopper.objects.filter(pk=pk).first() if pk else None
    return request._shopper


def send_code(request, email, ip):
    """
    Returns what went wrong, or "" if it's sent. The address may be a stranger's, so there's a limit
    that stops anyone from filling their inbox.
    """
    if not (
        (not ip or allow("code from", ip, most=60, within=HOUR))
        and allow("code", email, ip, most=5, within=15 * MINUTE)
        and allow("code", email, most=15, within=24 * HOUR)
    ):
        return "You've asked for several codes already. Please wait a while, then try again."
    code = f"{secrets.randbelow(1_000_000):06}"
    request.session["code"] = {"email": email, "hash": _hash(email, code), "until": time.time() + LASTS * 60, "tries": 0}
    words = render_to_string("shoppers/code_email.txt", {"code": code, "minutes": LASTS})
    if not send_mail(f"{code} is your TapnBuy code", words, None, [email], fail_silently=True):
        return "We couldn't send the email. Please try again in a few minutes. You can still order without signing in."
    return ""


def waiting_email(request):
    """The address we sent a code to, if that code can still be used."""
    code = request.session.get("code")
    return code["email"] if code and code["until"] > time.time() and code["tries"] < TRIES else None


def check_code(request, typed):
    """Signs them in if it's right."""
    email = waiting_email(request)
    # The session counts tries too, but this count holds however many times it's sent at once.
    if not email or not allow("code try", request.session["code"]["hash"], most=TRIES, within=HOUR):
        return False
    if not constant_time_compare(_hash(email, typed), request.session["code"]["hash"]):
        request.session["code"] = {**request.session["code"], "tries": request.session["code"]["tries"] + 1}
        return False
    del request.session["code"]
    _sign_in(request, email)
    return True


def _hash(email, code):
    return salted_hmac("shoppers.code", f"{email}\n{code}", algorithm="sha256").hexdigest()


@transaction.atomic
def _sign_in(request, email):
    from orders import basket, yours

    shopper, _ = Shopper.objects.get_or_create(email=email)
    shopper = Shopper.objects.select_for_update().get(pk=shopper.pk)
    # What this browser remembered moves in, so signing in never loses anything.
    yours.move_in(request, shopper)
    basket.move_in(request, shopper)
    request.session.cycle_key()  # A new session, in case someone else knew the old one.
    rotate_token(request)
    request.session["shopper"] = shopper.pk
    request.session.set_expiry(YEAR)
    request._shopper = shopper


def sign_out(request):
    """Nothing of theirs stays in this browser. It may be a shared phone."""
    for key in ["shopper", "code", "baskets", "yours"]:
        request.session.pop(key, None)
    request.session.cycle_key()
    request._shopper = None


def details(request):
    """To fill in the checkout for them."""
    shopper = find_shopper(request)
    return {field: getattr(shopper, field) for field in ["name", "phone", "address"]} if shopper else {}


def keep_details(request, **changes):
    """What they typed last time is the best guess for next time."""
    shopper = find_shopper(request)
    if shopper:
        for field, value in changes.items():
            setattr(shopper, field, value)
        shopper.save(update_fields=list(changes))
