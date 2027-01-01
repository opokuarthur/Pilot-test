"""Pages that customers see. No login, and never any private numbers."""

from types import SimpleNamespace

from django.conf import settings
from django.core.files.storage import default_storage
from django.core.paginator import Paginator
from django.db.models import Exists, F, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404, redirect, render
from django.utils.text import slugify
from django.views.decorators.clickjacking import xframe_options_sameorigin

from accounts.limits import HOUR, allow, visitor_ip
from orders.reviews import rating
from orders.yours import find_yours
from stores.access import vendor_page
from stores.forms import LookForm
from stores.models import Store
from stores.themes import THEMES

from .models import Item, ItemSize, LinkTap, find_public_item
from .shopfront import best_sellers, front_rows, price_steps
from .sources import find_source, is_preview, is_robot, is_vendor, remember_vendor, try_on
from .templatetags.money import cedis

# Someone who hasn't confirmed an email could be anyone, so we don't recommend their shop. Its own link still works.
LISTED = Q(is_listed=True, owner__email_confirmed_at__isnull=False)

USUAL_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"]


# What the front page shows a seller: each theme with a made-up order and profit.
SAMPLE_SALES = {
    "osu": ("suit", "Three-Piece Suit, L", "GH₵3,120", [30, 46, 38, 64, 55, 82, 100]),
    "adum": ("floral", "Floral Court Heels, 39", "GH₵1,840", [52, 40, 66, 48, 74, 100, 88]),
    "labone": ("gown", "Marigold Kaftan, M", "GH₵2,460", [24, 42, 58, 50, 78, 72, 100]),
}


def home(request):
    """The front page, the same on both sites."""
    apps = [("Instagram", "2,140", 100), ("WhatsApp", "1,480", 69), ("Snapchat", "1,000", 47)]
    looks = [
        {"slug": slug, "name": THEMES[slug]["name"], "for": THEMES[slug]["for"], "photo": photo, "item": item,
         "profit": profit, "bars": bars}
        for slug, (photo, item, profit, bars) in SAMPLE_SALES.items()
    ]  # fmt: skip
    return render(request, "home.html", {"themes": THEMES, "looks": looks, "apps": apps})


def shops(request):
    """
    Explore shops. Only shops whose vendor chose to be listed are shown. Typing the exact
    name or address opens any shop, because the seller must have given it to that person.
    """
    if not settings.EXPLORE:
        return redirect("home")
    name = request.GET.get("name", "")[:100].strip()
    # People may type the name, or paste the whole address.
    slug = slugify(name.rstrip("/").rpartition("/")[2])
    if slug and Store.public.filter(slug=slug).exists():
        return redirect("shop_page", slug)

    newest = Item.objects.filter(store=OuterRef("pk"), is_published=True).values("photo")[:1]
    found = Store.public.filter(LISTED).annotate(newest=Subquery(newest)).filter(newest__isnull=False)
    if name:
        found = found.filter(name__icontains=name)
    page = Paginator(found.order_by("-pk"), 24).get_page(request.GET.get("page"))
    for store in page:
        store.picture = store.cover.url if store.cover else default_storage.url(store.newest)
    return render(request, "storefront/shops.html", {"page": page, "name": name, "themes": THEMES})


SORTS = {"new": ("Newest", "-created_at"), "low": ("Lowest price", "price"), "high": ("Highest price", "-price")}


def market(request):
    """Shop all: every item in stock, from the shops that chose to be listed."""
    if not settings.EXPLORE:
        return redirect("home")
    in_stock = ItemSize.objects.filter(item=OuterRef("pk"), stock__gt=0)
    everything = Item.objects.filter(Exists(in_stock), is_published=True, store__in=Store.public.filter(LISTED))
    used = set(everything.order_by().values_list("category", flat=True).distinct())
    category, search = request.GET.get("category"), request.GET.get("q", "")[:80].strip()
    sort = request.GET.get("sort")
    category = category if category in Item.Category.values else ""
    sort = sort if sort in SORTS else "new"

    found = everything.filter(category=category) if category else everything
    if search:
        found = found.filter(Q(name__icontains=search) | Q(store__name__icontains=search))
    found = found.select_related("store").prefetch_related("sizes").order_by(SORTS[sort][1], "-pk")
    context = {
        "page": Paginator(found, 24).get_page(request.GET.get("page")),
        "categories": [each for each in Item.Category.choices if each[0] in used],
        "category": category,
        "search": search,
        "sorts": [(key, label) for key, (label, _) in SORTS.items()],
        "sort": sort,
    }
    return render(request, "storefront/market.html", context)


def shop_page(request, store_slug):
    store = get_object_or_404(Store.public, slug=store_slug)
    if is_preview(request):
        return redirect(store.get_absolute_url() + remember_vendor(request, store))
    find_source(request, store)  # Remembers the app while they look around.
    try_on(request, store)
    store.yours = find_yours(request, store)
    return _draw_shop(request, store)


@xframe_options_sameorigin
@vendor_page
def shop_preview(request):
    """The vendor's shop with settings they haven't saved, for the Customise page's frame."""
    store = request.store
    form = LookForm(request.GET, instance=store)
    form.is_valid()  # Writes every setting that is allowed onto the store, in memory only.
    form.remove_ticked()
    store.is_preview = True
    return _draw_shop(request, store, new_cover="new_cover" in request.GET)


def _draw_shop(request, store, new_cover=False):
    visible = store.items.filter(is_published=True).prefetch_related("sizes")
    on_sale = visible.filter(old_price__gt=F("price"))

    search, size = request.GET.get("q", "")[:80].strip(), request.GET.get("size", "")[:20]
    sale, category = "sale" in request.GET, request.GET.get("category", "")
    under, sort = request.GET.get("under", ""), request.GET.get("sort")
    under = int(under) if under.isascii() and under.isdigit() and len(under) < 7 else 0
    sort = sort if sort in SORTS else "new"
    used = set(visible.order_by().values_list("category", flat=True).distinct())
    categories = [each for each in Item.Category.choices if each[0] in used]
    category = category if category in used else ""
    found = on_sale if sale else visible
    if search:
        found = found.filter(name__icontains=search)
    if category:
        found = found.filter(category=category)
    if size:
        found = found.filter(sizes__size__iexact=size, sizes__stock__gt=0)
    if under:
        found = found.filter(price__lte=under)
    found = found.order_by(SORTS[sort][1], "-pk")

    in_stock = ItemSize.objects.filter(item__store=store, item__is_published=True, stock__gt=0)
    sizes = in_stock.exclude(size=ItemSize.ONE_SIZE).order_by("size").values_list("size", flat=True).distinct()
    # S, M, L first in their usual order, then anything else, such as shoe sizes.
    sizes = sorted(sizes, key=lambda size: USUAL_SIZES.index(size) if size in USUAL_SIZES else len(USUAL_SIZES))
    page = Paginator(found, 24).get_page(request.GET.get("page"))
    filtered = bool(search or size or sale or category or under or sort != "new")
    is_front = not filtered and page.number == 1
    items = list(visible)
    # The cover, then the newest items. No cover photo yet? Then only the newest items.
    newest = [item.photo for item in items[:3]]
    opening = [store.cover, *newest] if store.cover else newest
    if new_cover and not store.cover:  # Not uploaded yet, so the Customise page fills this in itself.
        opening = [SimpleNamespace(url="data:,"), *newest]
    context = {
        "store": store,
        "page": page,
        "cover_url": request.build_absolute_uri(opening[0].url) if opening else "",
        "opening": opening[: THEMES[store.look]["photos"]],
        "show_cover": bool(opening) and is_front,
        # Thrift shops have one of everything. Saying so once is better than a badge on every photo.
        "one_offs": _mostly_one_offs(page.object_list),
        "sizes": sizes[:12],
        "categories": categories,
        "category": category,
        "rating": rating(store.reviews),
        "has_sale": any(item.percent_off for item in items),
        "is_front": is_front,
        "count": len(items),
        "rows": front_rows(items, best_sellers(store, items), categories) if is_front else {},
        "prices": sorted({*price_steps(items), *([under] if under else [])}),
        "under": under,
        "sorts": [(key, label) for key, (label, _) in SORTS.items()],
        "sort": sort,
        "search": search,
        "size": size,
        "sale": sale,
        "filtered": filtered,
        "can_bargain": any(item.can_bargain for item in items),
    }
    return render(request, "storefront/shop.html", context)


def _mostly_one_offs(items):
    return len(items) > 1 and sum(item.stock == 1 for item in items) * 2 > len(items)


def item_page(request, store_slug, item_slug):
    item = find_public_item(store_slug, item_slug)
    if is_preview(request):
        return redirect(item.get_absolute_url() + remember_vendor(request, item.store))
    try_on(request, item.store)
    item.store.yours = find_yours(request, item.store)
    app = find_source(request, item.store)
    _count_view(request, item, app)

    more = list(item.store.items.filter(is_published=True).exclude(pk=item.pk).prefetch_related("sizes")[:4])
    link = request.build_absolute_uri(item.get_absolute_url())
    hello = f"Hello {item.store.name}, I have a question about the {item.name} ({cedis(item.price)}).\n{link}"
    return render(
        request,
        "storefront/item.html",
        {
            "store": item.store,
            "item": item,
            "more": more,
            "one_offs": _mostly_one_offs(more),
            "app": app,
            "rating": rating(item.reviews),
            "link": link,
            "photo_url": request.build_absolute_uri(item.photo.url),
            "contacts": item.store.contacts(hello),
        },
    )


def _count_view(request, item, app):
    """Count each visitor once per item and app. The vendor's own visits don't count."""
    if request.method != "GET" or is_robot(request) or is_vendor(request, item.store):
        return
    seen = request.session.get("tapped", [])
    key = f"{item.pk}-{app}"
    if key not in seen:
        request.session["tapped"] = [*seen[-99:], key]
        # A program that keeps no cookies looks new every time. Many phones share one address, so this is generous.
        ip = visitor_ip(request)
        if not ip or allow("view", key, ip, most=30, within=HOUR):
            LinkTap.add(item, app)
