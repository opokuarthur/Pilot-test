"""
Baskets: one for each shop, because each vendor delivers and gets paid separately.

A basket lives in the customer's browser session, so it needs no login. We only keep which sizes
and how many. Names, prices and stock are read fresh each time, so a basket is never out of date.
"""

from catalog.models import ItemSize

MAX_LINES, MAX_SHOPS = 20, 20


def _basket(request, store):
    return request.session.get("baskets", {}).get(str(store.pk), {"app": "other", "sizes": {}})


def _save(request, store, basket):
    others = [pair for pair in request.session.get("baskets", {}).items() if pair[0] != str(store.pk)]
    mine = [(str(store.pk), basket)] if basket["sizes"] else []
    request.session["baskets"] = dict([*others[1 - MAX_SHOPS :], *mine])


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
    return {int(key): sum(basket["sizes"].values()) for key, basket in request.session.get("baskets", {}).items()}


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
