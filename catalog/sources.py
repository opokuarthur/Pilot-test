"""
Which app brought a customer to a shop.

The rule: the last app that brought this visitor to this shop in the past 7 days gets the
credit, even if they look around the shop before they order. We remember it in the
visitor's own session, separately for each shop, and never share it between shops.

It can't be perfect. Someone who sees a post on their phone and orders on a laptop looks
like a new visitor, and so does someone who clears their cookies.
"""

import time
from urllib.parse import urlsplit

from stores.themes import THEMES

from .models import LinkTap, clean_app

App = LinkTap.App
REMEMBER = 7 * 24 * 60 * 60  # Seconds.

# WhatsApp and others open a link by themselves to draw its preview. That is not a customer.
ROBOTS = ("bot", "crawler", "spider", "preview", "facebookexternalhit", "whatsapp/", "curl/", "wget/", "python", "headless", "go-http")

# For links without an app's name, such as one already sitting in a bio. The first is the site the
# visitor came from. The second is how the app's built-in browser describes itself.
SITES = {
    "instagram.com": App.INSTAGRAM, "facebook.com": App.FACEBOOK, "tiktok.com": App.TIKTOK,
    "snapchat.com": App.SNAPCHAT, "t.co": App.X, "x.com": App.X, "twitter.com": App.X,
}  # fmt: skip
BROWSERS = [
    ("instagram", App.INSTAGRAM), ("musical_ly", App.TIKTOK), ("tiktok", App.TIKTOK), ("snapchat", App.SNAPCHAT),
    ("fban/", App.FACEBOOK), ("fbav/", App.FACEBOOK),
]  # fmt: skip


def is_robot(request):
    browser = request.headers.get("User-Agent", "").lower()
    return any(robot in browser for robot in ROBOTS)


def find_source(request, store):
    """The app to credit for this visit. Call it on every page where someone can enter a shop."""
    named = clean_app(request.GET.get("from"))
    remembered = request.session.get("sources", {})
    app, when = remembered.get(str(store.pk), (None, 0))
    if time.time() - when > REMEMBER:
        app = None

    if named not in (App.SHOP, App.OTHER):
        found = named
    elif app:
        return app
    else:
        found = _guess(request)
    if not found:
        return named
    if not is_robot(request):
        others = [pair for pair in remembered.items() if pair[0] != str(store.pk)]
        request.session["sources"] = dict([*others[-19:], (str(store.pk), [found, int(time.time())])])
    return found


def _guess(request):
    try:
        host = urlsplit(request.headers.get("Referer", "")).hostname or ""
    except ValueError:  # Browsers can send anything here.
        host = ""
    for site, app in SITES.items():
        if host == site or host.endswith("." + site):
            return app.value
    browser = request.headers.get("User-Agent", "").lower()
    return next((app.value for word, app in BROWSERS if word in browser), None)


# The vendor's own visits. They are logged in on the vendor site only, so the customer site can't
# recognise them by itself. The dashboard's "view" buttons say so with ?from=preview.


def is_preview(request):
    return request.GET.get("from") == "preview"


def remember_vendor(request, store):
    """
    Stop counting this browser's visits to this shop. The page then reloads without
    "preview" in its address, so a vendor who copies the address shares a normal link.
    """
    request.session["mine"] = [*{*request.session.get("mine", []), store.pk}]
    if "look" not in request.GET:
        request.session.pop("trying", None)  # "View my shop" shows the real one.
    query = request.GET.copy()
    del query["from"]
    return "?" + query.urlencode() if query else ""


def try_on(request, store):
    """
    "Try it on my shop": the vendor sees another theme on every page of their shop until they
    stop. Only their own browser sees it, and nothing is saved.
    """
    if not is_vendor(request, store):
        return
    if "look" in request.GET:
        request.session["trying"] = [store.pk, request.GET["look"]]
    shop, theme = request.session.get("trying", (None, None))
    if shop == store.pk and theme in THEMES and theme != store.look:
        store.trying = THEMES[theme]["name"]
        store.theme = theme


def is_vendor(request, store):
    return request.user.pk == store.owner_id or store.pk in request.session.get("mine", [])
