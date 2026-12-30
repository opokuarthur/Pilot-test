"""
The way back to an order or price request, for customers without a login.

Each one lives at its own private address. We remember in the customer's own browser which
ones they have opened, separately for each shop, so the shop can lead them back. Another
phone or browser doesn't know about them, so the private link still matters.

Someone who signs in has theirs kept in their account instead. See the shoppers app.
"""

from catalog.sources import is_robot
from catalog.templatetags.money import cedis
from offers.models import PriceRequest
from shoppers.signin import YEAR, find_shopper

from .models import Order

MAX_EACH_SHOP, MAX_SHOPS = 10, 20
MOST_SHOWN = 200


def remember(request, thing):
    """Call it when someone opens their order or price request."""
    if is_robot(request):
        return
    shopper = find_shopper(request)
    if shopper:
        (shopper.orders if isinstance(thing, Order) else shopper.offers).add(thing)
        return
    shops = request.session.get("yours", {})
    shop = str(thing.store_id)
    tokens = shops.get(shop, [])
    if thing.token not in tokens:
        others = [pair for pair in shops.items() if pair[0] != shop]
        request.session["yours"] = dict([*others[1 - MAX_SHOPS :], (shop, [*tokens[1 - MAX_EACH_SHOP :], thing.token])])
        request.session.set_expiry(YEAR)


def move_in(request, shopper):
    """What this browser remembered goes into the account of whoever just signed in."""
    tokens = _tokens(request)
    shopper.orders.add(*Order.objects.filter(token__in=tokens))
    shopper.offers.add(*PriceRequest.objects.filter(token__in=tokens))
    request.session.pop("yours", None)


def _tokens(request):
    return [token for shop in request.session.get("yours", {}).values() for token in shop]


def find_yours(request, store=None):
    """This customer's orders and price requests, at one shop or at all of them, newest first."""
    shopper, tokens = find_shopper(request), _tokens(request)
    if shopper:
        orders, offers = shopper.orders.all(), shopper.offers.all()
    elif tokens:
        # A token is long, random and only in this customer's hands, so it can't bring up anyone else's.
        orders, offers = Order.objects.filter(token__in=tokens), PriceRequest.objects.filter(token__in=tokens)
    else:
        return []
    orders = orders.select_related("store", "review").prefetch_related("lines__item")
    offers = offers.filter(order=None).select_related("store", "item", "item_size")
    if store:
        orders, offers = orders.filter(store=store), offers.filter(store=store)
    found = [_order(order) for order in orders[:MOST_SHOWN]] + [_offer(offer) for offer in offers[:MOST_SHOWN]]
    return sorted(found, key=lambda each: each["when"], reverse=True)


def sort_out(yours):
    """Split them into the parts of the page."""
    return [
        ("Price requests", [each for each in yours if each["open"] and each["is_request"]]),
        ("In progress", [each for each in yours if each["open"] and not each["is_request"]]),
        ("Past", [each for each in yours if not each["open"]]),
    ]


def _order(order):
    line = order.lines.all()[0]
    Status = Order.Status
    return {
        "name": order.title,
        "photo": line.item.photo if line.item else None,
        "status": "Order sent" if order.status == Status.NEW else f"Order {order.get_status_display().lower()}",
        "open": order.status in (Status.NEW, Status.CONFIRMED, Status.ON_THE_WAY),
        "is_request": False,
        "to_review": order.can_review and not hasattr(order, "review"),
        "shop": order.store.name,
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
        "is_request": True,
        "shop": offer.store.name,
        "when": offer.created_at,
        "url": offer.get_absolute_url(),
    }
