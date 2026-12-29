"""
The themes, each shown with a made-up shop.

The sample shops use the same templates as real shops, so what a vendor sees here is
what they get. They are written here and not in the database, so they can never mix
with real shops, orders or sales.
"""

from types import SimpleNamespace

from django.http import Http404
from django.shortcuts import render
from django.templatetags.static import static
from django.urls import reverse
from django.views.decorators.clickjacking import xframe_options_sameorigin

from stores.colours import text_on
from stores.themes import THEMES

CLOTHES, TROUSERS, SHOES, HEELS = "S M L XL", "30 32 34 36", "40 41 42 43 44", "37 38 39 40 41"

# Photo, name, price, old price, sizes, and which sizes are sold out.
SHOPS = {
    "osu": {
        "name": "KOFI & SONS", "headline": "Dressed for Accra", "colour": "#7a1f3d", "cover": "osu/cover",
        "tagline": "Menswear picked by hand and delivered the same day.",
        "items": [
            ("biker", "Leather Biker Jacket", 620, None, CLOTHES, ""),
            ("suit", "Checked Three-Piece Suit", 1150, None, CLOTHES, "S"),
            ("bomber", "Rust Bomber Jacket", 340, 420, CLOTHES, ""),
            ("tee", "Heavy White Tee", 110, None, CLOTHES, ""),
            ("chinos", "Olive Chinos", 210, None, TROUSERS, "30"),
            ("shirt", "White Office Shirt", 180, None, CLOTHES, ""),
            ("hoodie", "Grey Hoodie", 240, 290, CLOTHES, "XL"),
            ("trousers", "Black Straight Trousers", 230, None, TROUSERS, ""),
        ],
    },
    "adum": {
        "name": "SOLE KUMASI", "headline": "Step out in colour", "colour": "#c2410c", "cover": "adum/cover",
        "tagline": "Heels, boots and trainers, checked before they leave us.",
        "items": [
            ("loafer", "Tan Horsebit Loafers", 480, None, SHOES, ""),
            ("floral", "Floral Court Heels", 390, None, HEELS, "37"),
            ("boot", "Brown Lace-Up Boots", 560, 640, SHOES, ""),
            ("nude", "Nude Pointed Heels", 320, None, HEELS, ""),
            ("chukka", "Polished Chukka Boots", 520, None, SHOES, "44"),
            ("black", "Black Stiletto Heels", 350, None, HEELS, ""),
            ("block", "Block-Heel Ankle Boots", 430, None, HEELS, ""),
            ("navy", "Navy Suede Heels", 340, 400, HEELS, "41"),
            ("cover", "White Court Trainers", 360, None, SHOES, ""),
        ],
    },
    "labone": {
        "name": "Adwoa Serwaa", "headline": "The dry season collection", "colour": "#5b2c6f", "cover": "labone/cover",
        "tagline": "Dresses and separates for church, the office and the wedding you nearly forgot about.",
        "items": [
            ("gown", "Embroidered Marigold Kaftan", 540, None, CLOTHES, ""),
            ("plum", "Plum Shirt Dress", 380, None, CLOTHES, "S"),
            ("red", "Red Belted Dress", 420, 495, CLOTHES, ""),
            ("sea", "Powder Blue Wrap Gown", 460, None, CLOTHES, ""),
            ("skirt", "Black Skater Skirt", 190, None, CLOTHES, ""),
            ("rose", "Rose Tapered Trousers", 230, None, CLOTHES, "XL"),
            ("romper", "Olive Belted Romper", 260, None, CLOTHES, ""),
            ("violet", "Violet Evening Dress", 690, None, CLOTHES, ""),
            ("cover", "Print Blouse with White Collar", 280, None, CLOTHES, ""),
        ],
    },
}  # fmt: skip


class Rows(list):
    """A list that templates can use like a store's items: rows.all, rows.first."""

    def all(self):
        return self

    def first(self):
        return self[0] if self else None


def _photo(path):
    return SimpleNamespace(url=static(f"img/themes/{path}.webp"))


def _build(theme):
    """Return the sample shop for a theme, and its items."""
    if theme not in SHOPS:
        raise Http404
    shop = SHOPS[theme]
    home = reverse("sample_shop", args=[theme])
    store = SimpleNamespace(
        **{field: shop[field] for field in ["name", "headline", "tagline", "colour"]},
        is_sample=True,
        look=theme,
        text_colour=text_on(shop["colour"]),
        get_absolute_url=home,
        zones=Rows([SimpleNamespace(name="Accra", fee=25), SimpleNamespace(name="Kumasi", fee=45)]),
        momo_number=True,
        returns="Tell us within two days if the size is wrong and we will swap it.",
    )
    items = [_item(theme, row) for row in shop["items"]]
    return store, items


def _item(theme, row):
    photo, name, price, old_price, sizes, sold_out = row
    sizes = Rows(SimpleNamespace(pk=size, size=size, stock=0 if size in sold_out.split() else 4) for size in sizes.split())
    return SimpleNamespace(
        slug=photo,
        name=name,
        price=price,
        old_price=old_price,
        percent_off=round(100 - price * 100 / old_price) if old_price else 0,
        photo=_photo(f"{theme}/{photo}"),
        sizes=sizes,
        stock=sum(size.stock for size in sizes),
        can_bargain=True,
        description="",
        get_absolute_url=reverse("sample_item", args=[theme, photo]),
    )


def theme_page(request, theme):
    store, _ = _build(theme)
    others = {slug: each for slug, each in THEMES.items() if slug != theme}
    return render(request, "themes/theme.html", {"slug": theme, "theme": THEMES[theme], "store": store, "others": others})


@xframe_options_sameorigin  # The theme page shows it in a frame.
def sample_shop(request, theme):
    store, items = _build(theme)
    search, size, sale = request.GET.get("q", "")[:80].strip(), request.GET.get("size", ""), "sale" in request.GET
    found = [
        item
        for item in items
        if search.lower() in item.name.lower()
        and (not sale or item.percent_off)
        and (not size or any(each.size == size and each.stock for each in item.sizes))
    ]
    filtered = bool(search or size or sale)
    stocked = {each.size for item in items for each in item.sizes}
    opening = [_photo(SHOPS[theme]["cover"]), *(item.photo for item in items)]
    context = {
        "store": store,
        "page": SimpleNamespace(object_list=found, paginator=SimpleNamespace(count=len(found)), has_other_pages=False),
        "opening": opening[: THEMES[theme]["photos"]],
        "show_cover": not filtered,
        "sizes": list(dict.fromkeys(size for sizes in (CLOTHES, TROUSERS, HEELS, SHOES) for size in sizes.split() if size in stocked)),
        "has_sale": True,
        "search": search,
        "size": size,
        "sale": sale,
        "filtered": filtered,
        "can_bargain": True,
    }
    return render(request, "storefront/shop.html", context)


@xframe_options_sameorigin
def sample_item(request, theme, item_slug):
    store, items = _build(theme)
    item = next((item for item in items if item.slug == item_slug), None)
    if item is None:
        raise Http404
    more = [each for each in items if each is not item][:4]
    return render(request, "storefront/item.html", {"store": store, "item": item, "more": more})
