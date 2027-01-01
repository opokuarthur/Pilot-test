"""
One website for everyone. Sellers log in, and their customers open the links they share.

The same code can also run as two websites on one database. Then the SITE setting
says which one this copy is, and a page asked for on the wrong site is sent to the
right one. With SITE empty or "both", one address serves everyone.
"""

from django.conf import settings
from django.http import Http404
from django.shortcuts import redirect

# Every other page belongs to vendors, so a new page is private unless we add it here.
CUSTOMER_PAGES = {
    "shops", "shop_page", "item_page", "checkout", "offer_ask", "offer_checkout", "offer_page", "offer_take",
    "order_track", "my_orders", "all_orders", "order_review", "order_say_paid",
    "market", "item_choose", "basket", "basket_checkout",
    "shopper_account", "shopper_sign_in", "shopper_code", "shopper_sign_out", "shopper_delete",
    "report",
}  # fmt: skip
SHARED_PAGES = {
    "home", "photo", "pricing", "about", "help", "contact", "terms", "privacy", "theme_page", "sample_shop",
    "sample_item", "healthz",
}  # fmt: skip


def customer_link(request, path):
    """A full link to a customer page, to copy or send to someone."""
    return settings.CUSTOMER_URL + path if settings.CUSTOMER_URL else request.build_absolute_uri(path)


def vendor_link(path):
    """A full link to a vendor page, for emails."""
    return (settings.VENDOR_URL or settings.OWN_URL) + path


def addresses(request):
    """Lets every template link to the other site."""
    return {
        "vendor_url": settings.VENDOR_URL,
        "is_customer_site": settings.SITE == "customer",
        "customer_url": settings.CUSTOMER_URL,
        "explore": settings.EXPLORE,
        "contact_email": settings.CONTACT_EMAIL,
        "contact_whatsapp": settings.CONTACT_WHATSAPP,
        "shop_host": settings.CUSTOMER_URL.partition("://")[2] or request.get_host(),
    }


class KeepSitesApart:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_view(self, request, view, args, kwargs):
        page = request.resolver_match.url_name
        if not settings.SITE or page in SHARED_PAGES:
            return None
        right_site = "customer" if page in CUSTOMER_PAGES else "vendor"
        if right_site == settings.SITE:
            return None
        other = settings.CUSTOMER_URL if right_site == "customer" else settings.VENDOR_URL
        if other and request.method in ("GET", "HEAD"):
            return redirect(other + request.get_full_path())
        raise Http404
