"""Pages that customers see. No login, and never any private numbers."""

from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, render

from stores.models import Store
from stores.phones import whatsapp_link

from .models import Item, LinkTap, clean_app
from .templatetags.money import cedis

# WhatsApp and others open a link by themselves to draw its preview. That is not a customer.
ROBOTS = ("bot", "crawler", "spider", "preview", "facebookexternalhit", "whatsapp/")


def shop_page(request, store_slug):
    store = get_object_or_404(Store, slug=store_slug)
    visible = store.items.filter(is_published=True).prefetch_related("sizes")
    page = Paginator(visible, 24).get_page(request.GET.get("page"))
    return render(request, "storefront/shop.html", {"store": store, "page": page})


def item_page(request, store_slug, item_slug):
    item = get_object_or_404(
        Item.objects.select_related("store"), store__slug=store_slug, slug=item_slug, is_published=True
    )
    _count_tap(request, item)

    link = request.build_absolute_uri(item.get_absolute_url())
    hello = f"Hello {item.store.name}, I have a question about the {item.name} ({cedis(item.price)}).\n{link}"
    return render(
        request,
        "storefront/item.html",
        {
            "store": item.store,
            "item": item,
            "app": clean_app(request.GET.get("from")),
            "link": link,
            "photo_url": request.build_absolute_uri(item.photo.url),
            "whatsapp_url": whatsapp_link(item.store.whatsapp, hello),
        },
    )


def _count_tap(request, item):
    """Count each visitor once per item and app. The vendor's own visits don't count."""
    browser = request.headers.get("User-Agent", "").lower()
    if request.user == item.store.owner or any(robot in browser for robot in ROBOTS):
        return
    app = clean_app(request.GET.get("from"))
    seen = request.session.get("tapped", [])
    key = f"{item.pk}-{app}"
    if key not in seen:
        LinkTap.add(item, app)
        request.session["tapped"] = [*seen[-99:], key]
