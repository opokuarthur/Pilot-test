"""
The rows on a shop's front page: photo tiles, best sellers, the sale and what's new.

They are worked out from the shop's own items, so the vendor has nothing to set up. A row is left out
when it would have too little in it, or would only repeat the items just below it.
"""

from collections import Counter
from datetime import timedelta

from django.utils import timezone

from orders.models import Order, OrderItem

ENOUGH_ITEMS = 8  # With fewer, everything is in view already.
ENOUGH_SOLD, ENOUGH_BEST, MOST = 2, 3, 10
NEW_FOR, BEST_OVER = timedelta(days=14), timedelta(days=90)
PRICES = [50, 100, 150, 200, 250, 300, 350, 400, 500, 750, 1000, 1500, 2000, 3000, 5000]


def price_steps(items):
    """Round prices that some of the items cost less than, but not all of them."""
    prices = [item.price for item in items]
    return [step for step in PRICES if 0 < sum(price <= step for price in prices) < len(prices)]


def best_sellers(store, items):
    """
    The items in the most orders, best first. Orders the vendor typed in don't count: we only have
    their word for those, and customers will take "best seller" as a fact.
    """
    lines = OrderItem.objects.filter(order__store=store, order__created_at__gte=timezone.now() - BEST_OVER, returned=0)
    lines = lines.exclude(order__by_hand=True).exclude(order__status__in=[Order.Status.CANCELLED, Order.Status.RETURNED])
    # Counted by order, not by quantity, so one person buying ten doesn't decide it.
    orders = Counter(item for item, _ in set(lines.values_list("item", "order")))
    best = [item for item in items if item.stock and orders[item.pk] >= ENOUGH_SOLD]
    return sorted(best, key=lambda item: -orders[item.pk])[:MOST]


def front_rows(items, best, categories):
    """What to show above "All items". The items come newest first."""
    if len(items) < ENOUGH_ITEMS:
        return {}
    since = timezone.now() - NEW_FOR
    new = [item for item in items if item.stock and item.created_at >= since]
    on_sale = [item for item in items if item.stock and item.percent_off]
    best = best if len(best) >= ENOUGH_BEST else []
    # "All items" starts with the newest too. So this needs another row in between, and older items to follow.
    show_new = (best or on_sale) and 3 <= len(new) <= len(items) / 2
    return {
        "tiles": _tiles(items, categories),
        "best": best,
        "new": new[:MOST] if show_new else [],
        "deal": max(on_sale, key=lambda item: item.percent_off) if on_sale else None,
    }


def _tiles(items, categories):
    groups = []
    if len(categories) > 1:
        groups = [(label, f"?category={key}", [item for item in items if item.category == key]) for key, label in categories]
    groups.append(("On sale", "?sale", [item for item in items if item.percent_off]))
    steps = price_steps(items)
    if steps:
        # The price that splits off about a third of the shop.
        cheap = {step: [item for item in items if item.price <= step] for step in steps}
        step = min(steps, key=lambda step: abs(len(cheap[step]) - len(items) / 3))
        groups.append((f"GH₵{step:,} and under", f"?under={step}", cheap[step]))

    tiles, used = [], set()
    for label, link, found in groups:
        # A different photo on each tile, where there is one, and not a sold-out item's.
        found_photo = next((item for item in found if item.stock and item.photo.url not in used), None)
        if found_photo:
            used.add(found_photo.photo.url)
            tiles.append({"label": label, "link": link, "photo": found_photo.photo, "count": len(found)})
    return tiles if len(tiles) > 1 else []
