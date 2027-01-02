"""
Signing up and logging in with Google.

We send the seller to Google with a few one-time secrets. Google sends them back with a code, which we swap for
their details, straight from Google and never through their browser. We ask only for their email address.

It needs no extra package. It's off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. See docs/GOOGLE_SIGN_IN.md.
"""

import base64
import hashlib
import json
import logging
import re
import secrets
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils.crypto import constant_time_compare

from .models import User, clean_email

ASK, SWAP = "https://accounts.google.com/o/oauth2/v2/auth", "https://oauth2.googleapis.com/token"
ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
LASTS = 10 * 60  # Seconds to choose an account.
SECONDS_TO_WAIT = 8

# Google refuses to work inside these apps' own browsers, and sellers will often open our link there.
IN_APP = re.compile(r"Instagram|FBAN|FBAV|TikTok|musical_ly|Bytedance|Snapchat|; wv\)", re.I)

log = logging.getLogger(__name__)


class Problem(Exception):
    """Something we can tell the visitor in plain words."""


AGAIN = "That didn't work. Please try again, or use your email instead."
TAKEN = "This email already has an account. Log in with your email and password."


def ready():
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


def in_app_browser(request):
    return bool(IN_APP.search(request.META.get("HTTP_USER_AGENT", "")))


def _return_address(request):
    return request.build_absolute_uri(reverse("google_back"))


def begin(request, where=""):
    """The address at Google to send them to. The secrets stay in their session, so only this browser can finish."""
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    request.session["google"] = {
        "state": state, "nonce": nonce, "verifier": verifier, "where": where, "until": time.time() + LASTS,
    }  # fmt: skip
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{ASK}?" + urlencode({
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": _return_address(request),
        "response_type": "code",
        "scope": "openid email",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",  # Shared phones are common, so they always choose.
    })  # fmt: skip


def finish(request):
    """Returns the user Google vouches for, and where they were going."""
    started = request.session.pop("google", None)  # Each try works once.
    if not started or started["until"] < time.time():
        raise Problem("That took too long. Please try again.")
    if not constant_time_compare(request.GET.get("state", ""), started["state"]):
        raise Problem(AGAIN)
    if request.GET.get("error") == "access_denied":
        raise Problem("You didn't finish with Google. Try again, or use your email instead.")
    code = request.GET.get("code", "")
    if not code:
        raise Problem(AGAIN)
    person = _read(_swap(code, started["verifier"], _return_address(request)), started["nonce"])
    return find_user(person), started["where"]


def _swap(code, verifier, address):
    """Gives Google the code, and our own secret, for a note that says who this is."""
    form = urlencode({
        "grant_type": "authorization_code", "code": code, "code_verifier": verifier, "redirect_uri": address,
        "client_id": settings.GOOGLE_CLIENT_ID, "client_secret": settings.GOOGLE_CLIENT_SECRET,
    }).encode()  # fmt: skip
    try:
        with urlopen(Request(SWAP, data=form, method="POST"), timeout=SECONDS_TO_WAIT) as answer:
            return json.load(answer)["id_token"]
    except (OSError, ValueError, KeyError, TypeError) as error:
        # Only the kind of error: the rest could hold the code or someone's details.
        log.error("Google sign-in: no answer we could use (%s %s).", type(error).__name__, getattr(error, "code", ""))
        raise Problem("We couldn't reach Google. Please try again, or use your email instead.") from None


def _read(token, nonce):
    """
    Checks that the note is from Google, for us, for this visit, and still fresh.

    We don't check its signature, because it came to us straight from Google over HTTPS. Never use this on a
    note that came through a browser.
    """
    try:
        middle = token.split(".")[1]
        note = json.loads(base64.urlsafe_b64decode(middle + "=" * (-len(middle) % 4)))
        good = (
            note["iss"] in ISSUERS
            and note["aud"] == settings.GOOGLE_CLIENT_ID
            and note["exp"] > time.time()
            and constant_time_compare(note["nonce"], nonce)
            and note["sub"]
            and note["email"]
        )
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        good = False
    if not good:
        log.error("Google sign-in: the note didn't pass our checks.")
        raise Problem(AGAIN)
    if note.get("email_verified") is not True:
        raise Problem("Google hasn't checked that email address yet. Use your email instead.")
    return note


def _runs_the_mailbox(note, email):
    """
    Google can only speak for addresses it runs itself. Someone may have opened a Google account years ago with a
    Yahoo or work address that now belongs to another person.
    """
    return email.endswith("@gmail.com") or bool(note.get("hd"))


@transaction.atomic
def _find_or_make(note):
    # Google's own number for them. Their address can change, or pass to someone else, but this never does.
    user = User.objects.filter(google_id=note["sub"]).first()
    if user:
        return user
    email = clean_email(note["email"])
    sure = _runs_the_mailbox(note, email)
    user = User.objects.select_for_update().filter(email=email).first()
    if user is None:
        user = User(email=email, google_id=note["sub"])
        user.set_unusable_password()
        user.save()
        user.is_new = True
    elif user.google_id or not sure:
        raise Problem(TAKEN)
    else:
        user.google_id = note["sub"]
        if not user.email_confirmed_at:
            # Anyone could have typed this address. Whoever did would keep a way in, so their password stops
            # working, and that logs them out everywhere too.
            user.set_unusable_password()
            user.was_unconfirmed = True
        user.save()
    if sure:
        user.confirm_email()
    return user


def find_user(note):
    try:
        user = _find_or_make(note)
    except IntegrityError:  # A double tap: the other one is making the account right now.
        raise Problem(AGAIN) from None
    if not user.is_active:
        raise Problem("This account is closed. Contact us if you think that's a mistake.")
    return user
