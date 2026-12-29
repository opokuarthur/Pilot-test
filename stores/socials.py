"""The social media accounts a vendor can show on their shop."""

import re
from urllib.parse import parse_qs, urlsplit

from django.core.exceptions import ValidationError

# For each app: its name, the link to a profile there, and the addresses a vendor may paste.
SOCIALS = {
    "instagram": ("Instagram", "https://www.instagram.com/{}/", ["instagram.com"]),
    "tiktok": ("TikTok", "https://www.tiktok.com/@{}", ["tiktok.com"]),
    "snapchat": ("Snapchat", "https://www.snapchat.com/add/{}", ["snapchat.com"]),
    "facebook": ("Facebook", "https://www.facebook.com/{}", ["facebook.com", "fb.com"]),
    "x": ("X", "https://x.com/{}", ["x.com", "twitter.com"]),
}
ACTIVE_CHOICES = [("whatsapp", "WhatsApp"), *((app, social[0]) for app, social in SOCIALS.items())]


def clean_handle(app, value):
    """
    Save only the name: "@ama.fashion" and a pasted profile link both become "ama.fashion".

    We build the link ourselves, so a shop can never send its customers anywhere else.
    """
    label, _, sites = SOCIALS[app]
    text = value.strip()
    if "/" in text:
        try:
            address = urlsplit(text if "://" in text else f"https://{text}")
            host = (address.hostname or "").removeprefix("www.").removeprefix("m.")
        except ValueError:  # Not a real address, such as "http://[".
            host = ""
        if host not in sites:
            raise ValidationError(f"This isn't a {label} link. Enter only your {label} name.")
        parts = [part for part in address.path.split("/") if part and part != "add"]
        text = parts[0] if parts else ""
        if text == "profile.php":  # Facebook pages without a name have a number.
            text = parse_qs(address.query).get("id", [""])[0]
        elif text in ("share", "p", "reel", "people", "groups"):
            raise ValidationError(f"This link isn't a profile. Enter only your {label} name.")
    text = text.removeprefix("@")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,60}", text):
        raise ValidationError(f"Enter your {label} name, like ama.fashion, with no spaces.")
    return text
