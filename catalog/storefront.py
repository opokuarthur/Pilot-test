"""Pages that customers see. No login, and never any private numbers."""

from django.conf import settings
from django.core.paginator import Paginator
from django.db.models import F
from django.shortcuts import get_object_or_404, redirect, render
from django.utils.text import slugify

from stores.models import Store
from stores.phones import whatsapp_link

from .models import ItemSize, LinkTap, clean_app, find_public_item
from .templatetags.money import cedis

# WhatsApp and others open a link by themselves to draw its preview. That is not a customer.
ROBOTS = ("bot", "crawler", "spider", "preview", "facebookexternalhit", "whatsapp/")


USUAL_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"]


def home(request):
    """The front page. Each site has its own."""
    return render(request, "storefront/home.html" if settings.SITE == "customer" else "home.html")


def find_shop(request):
    """Opens a shop by its name. We never list shops: a vendor's customers are their own."""
    name = request.GET.get("name", "")[:100].strip()
    # People may type the name, or paste the whole address.
    slug = slugify(name.rstrip("/").rpartition("/")[2])
    if slug and Store.objects.filter(slug=slug).exists():
        return redirect("shop_page", slug)
    return render(request, "storefront/home.html", {"name": name, "not_found": bool(name)})


def shop_page(request, store_slug):
    store = get_object_or_404(Store, slug=store_slug)
    visible = store.items.filter(is_published=True).prefetch_related("sizes")
    on_sale = visible.filter(old_price__gt=F("price"))

    search, size = request.GET.get("q", "")[:80].strip(), request.GET.get("size", "")[:20]
    sale = "sale" in request.GET
    found = on_sale if sale else visible
    if search:
        found = found.filter(name__icontains=search)
    if size:
        found = found.filter(sizes__size__iexact=size, sizes__stock__gt=0)

    in_stock = ItemSize.objects.filter(item__store=store, item__is_published=True, stock__gt=0)
    sizes = in_stock.exclude(size=ItemSize.ONE_SIZE).order_by("size").values_list("size", flat=True).distinct()
    # S, M, L first in their usual order, then anything else, such as shoe sizes.
    sizes = sorted(sizes, key=lambda size: USUAL_SIZES.index(size) if size in USUAL_SIZES else len(USUAL_SIZES))
    page = Paginator(found, 24).get_page(request.GET.get("page"))
    filtered = bool(search or size or sale)
    newest = visible.first()
    cover = store.cover or (newest.photo if newest else None)  # No cover photo yet? Use the newest item.
    context = {
        "store": store,
        "page": page,
        "cover_url": request.build_absolute_uri(cover.url) if cover else "",
        "show_cover": bool(newest) and not filtered and page.number == 1,
        "sizes": sizes[:12],
        "has_sale": on_sale.exists(),
        "search": search,
        "size": size,
        "sale": sale,
        "filtered": filtered,
        "can_bargain": visible.filter(can_bargain=True).exists(),
    }
    return render(request, "storefront/shop.html", context)


def item_page(request, store_slug, item_slug):
    item = find_public_item(store_slug, item_slug)
    _count_tap(request, item)

    link = request.build_absolute_uri(item.get_absolute_url())
    hello = f"Hello {item.store.name}, I have a question about the {item.name} ({cedis(item.price)}).\n{link}"
    return render(
        request,
        "storefront/item.html",
        {
            "store": item.store,
            "item": item,
            "more": item.store.items.filter(is_published=True).exclude(pk=item.pk).prefetch_related("sizes")[:4],
            "app": clean_app(request.GET.get("from")),
            "link": link,
            "photo_url": request.build_absolute_uri(item.photo.url),
            "whatsapp_url": whatsapp_link(item.store.whatsapp, hello),
        },
    )


def _count_tap(request, item):
    """Count each visitor once per item and app. The vendor's own visits don't count."""
    if request.GET.get("from") == "preview":  # The vendor, looking at their own item.
        return
    browser = request.headers.get("User-Agent", "").lower()
    if request.user == item.store.owner or any(robot in browser for robot in ROBOTS):
        return
    app = clean_app(request.GET.get("from"))
    seen = request.session.get("tapped", [])
    key = f"{item.pk}-{app}"
    if key not in seen:
        LinkTap.add(item, app)
        request.session["tapped"] = [*seen[-99:], key]
