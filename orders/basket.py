"""
Baskets: one for each shop, because each vendor delivers and gets paid separately.

A basket lives in the customer's browser session, so it needs no login. For someone who has signed in
it lives in their account, so it's the same on every phone. We only keep which sizes and how many. Names, prices and stock are read fresh each time, so a basket is never out of date.
"""

from django.db import transaction

from catalog.models import ItemSize
from shoppers.signin import YEAR, find_shopper

MAX_LINES, MAX_SHOPS = 20, 20


def _all(request):
    shopper = find_shopper(request)
    return shopper.baskets if shopper else request.session.get("baskets", {})


def _basket(request, store):
    return _all(request).get(str(store.pk), {"app": "other", "sizes": {}})


def _save(request, store, basket):
    shopper = find_shopper(request)
    if shopper:
        with transaction.atomic():  # They may be using another phone at the same moment.
            now = type(shopper).objects.select_for_update().get(pk=shopper.pk)
            shopper.baskets = _with(now.baskets, store.pk, basket)
            shopper.save(update_fields=["baskets"])
    else:
        request.session["baskets"] = _with(request.session.get("baskets", {}), store.pk, basket)
        request.session.set_expiry(YEAR)


def _with(baskets, shop, basket):
    others = [pair for pair in baskets.items() if pair[0] != str(shop)]
    mine = [(str(shop), basket)] if basket["sizes"] else []
    return dict([*others[1 - MAX_SHOPS :], *mine])


def move_in(request, shopper):
    """This browser's baskets go into the account of whoever just signed in, on top of what's there."""
    for shop, basket in request.session.pop("baskets", {}).items():
        sizes = dict(shopper.baskets.get(shop, {}).get("sizes", {}))
        for size, many in basket["sizes"].items():
            if size in sizes or len(sizes) < MAX_LINES:
                sizes[size] = max(many, sizes.get(size, 0))  # Not added up: it's often the same thing twice.
        shopper.baskets = _with(shopper.baskets, shop, {**basket, "sizes": sizes})
    shopper.save(update_fields=["baskets"])


def add(request, store, size, app):
    """Add one. Returns False when the basket is full."""
    basket = _basket(request, store)
    sizes = basket["sizes"]
    if str(size.pk) not in sizes and len(sizes) >= MAX_LINES:
        return False
    sizes[str(size.pk)] = min(sizes.get(str(size.pk), 0) + 1, size.stock, 100)
    _save(request, store, {"app": app, "sizes": {key: many for key, many in sizes.items() if many}})
    return True


def change(request, store, size_id, quantity):
    """Set how many. Zero takes it out."""
    basket = _basket(request, store)
    if size_id in basket["sizes"]:
        basket["sizes"][size_id] = max(0, min(quantity, 100))
        _save(request, store, {**basket, "sizes": {key: many for key, many in basket["sizes"].items() if many}})


def empty(request, store):
    _save(request, store, {"sizes": {}})


def count(request, store):
    return sum(_basket(request, store)["sizes"].values())


def came_from(request, store):
    return _basket(request, store)["app"]


def shops(request):
    """The shops where this customer has something in a basket, and how many things."""
    return {int(key): sum(basket["sizes"].values()) for key, basket in _all(request).items()}


def read(request, store):
    """What is in it, at today's prices. Anything the vendor has removed is left out."""
    wanted = _basket(request, store)["sizes"]
    sizes = ItemSize.objects.filter(
        pk__in=wanted, item__store=store, item__is_published=True, item__deleted_at=None
    ).select_related("item__store")
    rows = []
    for size in sorted(sizes, key=lambda size: list(wanted).index(str(size.pk))):
        quantity = min(wanted[str(size.pk)], size.stock)
        rows.append({
            "size": size,
            "item": size.item,
            "quantity": quantity,
            "fewer": quantity < wanted[str(size.pk)],
            "total": size.item.price * quantity,
        })  # fmt: skip
    return rows
