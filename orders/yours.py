"""
The way back to an order or price request, for customers without a login.

Each one lives at its own private address. We remember in the customer's own browser which
ones they have opened, separately for each shop, so the shop can lead them back. Another
phone or browser doesn't know about them, so the private link still matters.
"""

from catalog.sources import is_robot
from catalog.templatetags.money import cedis
from offers.models import PriceRequest

from .models import Order

MAX_EACH_SHOP, MAX_SHOPS = 10, 20


def remember(request, thing):
    """Call it when someone opens their order or price request."""
    if is_robot(request):
        return
    shops = request.session.get("yours", {})
    shop = str(thing.store_id)
    tokens = shops.get(shop, [])
    if thing.token not in tokens:
        others = [pair for pair in shops.items() if pair[0] != shop]
        request.session["yours"] = dict([*others[1 - MAX_SHOPS :], (shop, [*tokens[1 - MAX_EACH_SHOP :], thing.token])])


def find_yours(request, store):
    """This browser's orders and price requests at this shop, newest first."""
    tokens = request.session.get("yours", {}).get(str(store.pk))
    if not tokens:
        return []
    orders = store.orders.filter(token__in=tokens).prefetch_related("lines__item")
    offers = store.offers.filter(token__in=tokens, order=None).select_related("item", "item_size")
    found = [_order(order) for order in orders] + [_offer(offer) for offer in offers]
    return sorted(found, key=lambda each: each["when"], reverse=True)


def _order(order):
    line = order.lines.all()[0]
    Status = Order.Status
    return {
        "name": line.name,
        "photo": line.item.photo if line.item else None,
        "status": "Order sent" if order.status == Status.NEW else f"Order {order.get_status_display().lower()}",
        "open": order.status in (Status.NEW, Status.CONFIRMED, Status.ON_THE_WAY),
        "when": order.created_at,
        "url": order.get_absolute_url(),
    }


def _offer(offer):
    Status = PriceRequest.Status
    is_open = offer.status in (Status.WAITING, Status.COUNTERED, Status.ACCEPTED)
    if is_open and not (offer.item.is_published and offer.item_size.stock):
        status, is_open = "No longer available", False
    elif offer.has_expired:
        status, is_open = "This price has ended", False
    else:
        status = {
            Status.WAITING: f"You asked for {cedis(offer.asked)}, waiting for an answer",
            Status.COUNTERED: f"The seller suggests {cedis(offer.price)}" if offer.answer else "",
            Status.ACCEPTED: f"Your price is {cedis(offer.price)}" if offer.answer else "",
        }.get(offer.status, f"The seller can't do {cedis(offer.asked)}")
    return {
        "name": offer.item.name,
        "photo": offer.item.photo,
        "status": status,
        "open": is_open,
        "when": offer.created_at,
        "url": offer.get_absolute_url(),
    }
