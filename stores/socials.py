"""The social media accounts a vendor can show on their shop."""

import re
from urllib.parse import parse_qs, urlsplit

from django.core.exceptions import ValidationError

# For each app: its name, the link to a profile there, and the addresses a vendor may paste.
SOCIALS = {
    "instagram": ("Instagram", "https://www.instagram.com/{}/", ["instagram.com", "ig.me"]),
    "tiktok": ("TikTok", "https://www.tiktok.com/@{}", ["tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]),
    "snapchat": ("Snapchat", "https://www.snapchat.com/add/{}", ["snapchat.com"]),
    "facebook": ("Facebook", "https://www.facebook.com/{}", ["facebook.com", "web.facebook.com", "fb.com", "m.me"]),
    "x": ("X", "https://x.com/{}", ["x.com", "twitter.com"]),
}
# Links that open a chat straight away. Meta only promises these for professional Instagram accounts and
# Facebook Pages, so they're never the only way. The other apps have no such link.
CHATS = {"instagram": "https://ig.me/m/{}", "facebook": "https://m.me/{}"}
ACTIVE_CHOICES = [("whatsapp", "WhatsApp"), *((app, social[0]) for app, social in SOCIALS.items())]


# The short links that "Share profile" copies on a phone. They hide the account's name, so we keep the short
# code instead, such as "share/1AbCdE". For each app: how we save it, and the link it stands for.
SHORT = {
    "facebook": {"share": "https://www.facebook.com/share/{}/"},
    "snapchat": {"t": "https://www.snapchat.com/t/{}"},
    "tiktok": {
        "t": "https://www.tiktok.com/t/{}/",
        "vm": "https://vm.tiktok.com/{}/",
        "vt": "https://vt.tiktok.com/{}/",
    },
}


def profile_link(app, saved):
    """The link to a vendor's page, from what clean_handle saved."""
    kind, slash, code = saved.partition("/")
    return SHORT[app][kind].format(code) if slash else SOCIALS[app][1].format(saved)


def clean_handle(app, value):
    """
    A vendor may paste a link or type a name. "@ama.fashion" and a link to that page both become "ama.fashion".

    We keep only the name, or a short link's code, and build the link ourselves. So a shop can never
    send its customers to another website.
    """
    label, _, sites = SOCIALS[app]
    text = value.strip()
    pasted = re.search(r"https?://\S+", text)
    if pasted:  # Apps often copy some words along with the link.
        text = pasted[0]
    if "/" in text:
        text = _read_link(text, label, sites, SHORT.get(app, {}))
    text = text.removeprefix("@")
    if not re.fullmatch(r"([a-z]{1,5}/)?[A-Za-z0-9._-]{1,60}", text) or len(text) > 60:
        raise ValidationError(f"Paste the link to your {label} page, or type your name there, like ama.fashion.")
    return text


def _read_link(text, label, sites, short):
    try:
        address = urlsplit(text if "://" in text else f"https://{text}")
        host = (address.hostname or "").removeprefix("www.")
        host = host if host in sites else host.removeprefix("m.")  # m.me is Messenger's own address.
    except ValueError:  # Not a real address, such as "http://[".
        host = ""
    if host not in sites:
        raise ValidationError(f"This isn't a {label} link. Open your {label} page and copy its link.")
    parts = [part for part in address.path.split("/") if part and part != "add"]
    first, last = (parts[0], parts[-1]) if parts else ("", "")
    if host in ("vm.tiktok.com", "vt.tiktok.com"):
        return f"{host[:2]}/{first}"
    if host == "ig.me" and first == "m":  # Their own chat link, such as ig.me/m/ama.fashion.
        return last if len(parts) == 2 else ""
    if first in short and len(parts) == 2:
        return f"{first}/{last}"
    if first == "profile.php":  # Facebook pages without a name have a number.
        return parse_qs(address.query).get("id", [""])[0]
    if "facebook.com" in sites and first in ("p", "people"):  # /people/Ama-Fashion/61550001 or /p/Ama-Fashion-61550001
        number = re.search(r"\d{6,}$", last)
        return number[0] if number else ""
    if first in ("share", "p", "reel", "reels", "stories", "groups", "t", "explore", "watch"):
        raise ValidationError(f"This link opens a post, not your page. Open your {label} page and copy its link.")
    return first
