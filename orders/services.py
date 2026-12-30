"""
The steps that change orders and stock.

Each one runs inside a transaction: either everything in it happens, or
nothing does. select_for_update makes a second person wait their turn, so two
customers can't both take the last item.
"""

from datetime import datetime, time

from django.db import transaction
from django.db.models import F, Max
from django.utils import timezone

from accounts.limits import allow_customer
from catalog.models import ItemSize
from offers.models import PriceRequest
from stores import alerts
from stores.models import Store

from .models import Customer, Order, OrderItem

MAX_WAITING_ORDERS = 5
MAX_TOTAL = 10_000_000  # More than any real order, and it fits in the database.


class CannotOrder(Exception):
    """Holds a message we can show to the customer."""


def place_order(*, item, size_id, quantity, price_shown, offer=None, **details):
    """Order one item, at its normal price or at the price agreed for this customer."""
    return place_basket(item.store, [(size_id, quantity, price_shown)], item=item, offer=offer, **details)


@transaction.atomic
def place_basket(
    store, wanted, *, form_key, name, phone, zone, address, note, payment, app, ip="", item=None, offer=None
):
    """
    Order everything in "wanted", or nothing at all. Each entry is a size's pk, how many, and
    the price the customer saw.
    """
    # Everyone who wants one of these sizes waits here until the order before them is done. Always
    # locking in the same order stops two baskets from waiting for each other forever.
    sizes = ItemSize.objects.select_for_update(of=("self",)).filter(item__store=store).order_by("pk")
    if item:
        sizes = sizes.filter(item=item)
    sizes = {size.pk: size for size in sizes.filter(pk__in=[size_id for size_id, _, _ in wanted])}

    earlier = Order.objects.filter(form_key=form_key, store=store).first()
    if earlier:
        return earlier  # The customer tapped twice.

    items = store.items.in_bulk({size.item_id for size in sizes.values()})
    if offer:
        # Lock the request too, so an agreed price can only be used once.
        offer = PriceRequest.objects.select_for_update().get(pk=offer.pk)
    lines = []
    for size_id, quantity, price_shown in sorted(wanted, key=lambda each: each[0]):
        size = sizes.get(size_id)
        found = items.get(size.item_id) if size else None
        if found is None:  # The seller has just deleted the item, or this size.
            raise CannotOrder("Sorry, this is no longer available.")
        this = f"the {found.name}" if len(wanted) > 1 else "this"
        if not found.is_published or size.stock == 0:
            raise CannotOrder(f"Sorry, {this} has just sold out.")
        if quantity > size.stock:
            of_this = f" of {this}" if len(wanted) > 1 else ""
            raise CannotOrder(f"Only {size.stock} left{of_this}. Please choose a smaller quantity.")
        price = found.price
        if offer:
            if not offer.can_order or offer.item_size_id != size.pk or quantity != 1:
                raise CannotOrder("This agreed price can't be used any more.")
            price = offer.price
        if price_shown != price:
            raise CannotOrder("The price has just changed. Please check it and order again.")
        lines.append(
            OrderItem(
                item=found, item_size=size, name=found.name, size=size.size, listed_price=found.price, price=price,
                cost=found.cost, quantity=quantity,
            )
        )  # fmt: skip
    goods = sum(line.price * line.quantity for line in lines)
    if not lines or goods > MAX_TOTAL:
        raise CannotOrder("Please check what is in your basket, then try again.")

    # Locking the store makes order numbers count up without gaps or repeats.
    store = Store.objects.select_for_update().get(pk=store.pk)
    customer = _find_customer(store, phone, name)
    # Stops one person from tying up all the stock with orders that aren't real.
    if customer.orders.filter(status=Order.Status.NEW).count() >= MAX_WAITING_ORDERS:
        raise CannotOrder("You have several orders waiting already. Please message the seller first.")

    # The same person can type a different phone number each time.
    if not allow_customer("order", store, ip):
        raise CannotOrder("Too many orders have come from your connection. Please message the seller to order.")

    fee = zone.fee if zone else 0
    order = Order.objects.create(
        store=store,
        customer=customer,
        number=_next_number(store),
        form_key=form_key,
        payment=payment,
        app=app,
        name=name,
        zone_name=zone.name if zone else "",
        address=address,
        note=note,
        fee=fee,
        total=goods + fee,
    )
    for line in lines:
        line.order = order
        line.item_size.stock -= line.quantity
        line.item_size.save(update_fields=["stock"])
    OrderItem.objects.bulk_create(lines)
    if offer:
        offer.status, offer.order = PriceRequest.Status.ORDERED, order
        offer.save(update_fields=["status", "order"])
    alerts.new_order(order)
    return order


def _find_customer(store, phone, name):
    """The same phone is the same customer. Call it only while the store is locked."""
    customer, _ = Customer.objects.get_or_create(store=store, phone=phone, defaults={"name": name})
    if name and not customer.name:  # The vendor once added an order with only a phone number.
        customer.name = name
        customer.save(update_fields=["name"])
    return customer


def _next_number(store):
    """Call it only while the store is locked."""
    return (store.orders.aggregate(last=Max("number"))["last"] or 1000) + 1


@transaction.atomic
def add_order(
    store, *, item, size, name, cost, form_key, quantity, price, sold_on, app, delivered, paid_with, customer_name,
    phone, address, fee, from_stock,
):  # fmt: skip
    """
    A sale the vendor made somewhere else, such as in a chat or in person. "item" and "size" are
    None for something they never posted, and then "name" and "cost" say what it was.
    """
    if size:
        size = item.sizes.select_for_update().filter(pk=size.pk).first()
    earlier = store.orders.filter(form_key=form_key).first()
    if earlier:
        return earlier  # The vendor tapped twice.
    if item and size is None:
        raise CannotOrder("This size has just been removed. Open the page again.")
    if size and from_stock:
        if quantity > size.stock:
            raise CannotOrder(
                f"You have {size.stock} left in stock. If you've already counted this sale, untick “Take it off my stock”."
            )
        size.stock -= quantity
        size.save(update_fields=["stock"])

    store = Store.objects.select_for_update().get(pk=store.pk)
    customer = None
    if phone:
        customer = _find_customer(store, phone, customer_name)
    order = Order.objects.create(
        store=store,
        customer=customer,
        number=_next_number(store),
        form_key=form_key,
        by_hand=True,
        status=Order.Status.COMPLETED if delivered else Order.Status.CONFIRMED,
        payment=paid_with,
        is_paid=bool(paid_with),
        app=app,
        name=customer_name,
        address=address,
        fee=fee,
        total=price * quantity + fee,
    )
    if sold_on != timezone.localdate():
        # Midday keeps it on the right day. created_at sets itself, so it can only be changed afterwards.
        order.created_at = timezone.make_aware(datetime.combine(sold_on, time(12)))
        order.save(update_fields=["created_at"])
    OrderItem.objects.create(
        order=order,
        item=item,
        item_size=size,
        name=item.name if item else name,
        size=size.size if size else ItemSize.ONE_SIZE,
        listed_price=item.price if item else price,
        price=price,
        cost=item.cost if item else cost,
        quantity=quantity,
        from_stock=bool(size and from_stock),
    )
    return order


@transaction.atomic
def delete_order(store, number):
    """Take back an order the vendor added by mistake, as if it had never been typed."""
    order = store.orders.select_for_update().get(number=number)
    if not order.can_delete:
        return False
    if order.status != Order.Status.CANCELLED:  # Cancelling has already put the stock back.
        for line in order.lines.filter(from_stock=True):
            ItemSize.objects.filter(pk=line.item_size_id).update(stock=F("stock") + line.quantity)
    customer = order.customer
    order.delete()
    if customer and not customer.orders.exists():
        customer.delete()  # We only knew them from this mistake.
    return True


@transaction.atomic
def move_order(store, number, expected):
    """
    Move an order to its next step. Returns False if it was no longer at the
    step the vendor saw, for example after a double tap.
    """
    order = store.orders.select_for_update().get(number=number)
    if order.status != expected or order.next_status is None:
        return False
    order.status = order.next_status
    order.save(update_fields=["status"])
    return True


@transaction.atomic
def cancel_order(store, number):
    """Cancel an order and put its stock back, once."""
    order = store.orders.select_for_update().get(number=number)
    if not order.can_cancel:
        return False
    order.status = Order.Status.CANCELLED
    order.save(update_fields=["status"])
    for line in order.lines.order_by("item_size_id"):  # The same order as place_basket, so they can't clash.
        ItemSize.objects.filter(pk=line.item_size_id).update(stock=F("stock") + line.quantity)
    return True


@transaction.atomic
def say_paid(order, paid_from):
    """
    The customer says they've sent the money. The vendor is told, and checks: we can't see their Mobile
    Money, so it isn't paid until they say so. Returns False if there was nothing to say, such as a double tap.
    """
    order = Order.objects.select_for_update(of=("self",)).select_related("store__owner").get(pk=order.pk)
    if not order.can_claim:
        return False
    order.claim, order.claimed_at, order.paid_from = Order.Claim.SENT, timezone.now(), paid_from
    order.payment = Order.Payment.MOMO  # They may have chosen cash first.
    order.save(update_fields=["claim", "claimed_at", "paid_from", "payment"])
    alerts.payment_sent(order)
    return True


@transaction.atomic
def set_paid(store, number, answer):
    """The vendor's word on the money: "yes", "missing" when a customer's payment hasn't come, or "no"."""
    order = store.orders.select_for_update().get(number=number)
    if answer == "missing" and (order.is_paid or order.claim != Order.Claim.SENT):
        return
    order.is_paid = answer == "yes"
    order.claim = Order.Claim.MISSING if answer == "missing" else ""
    order.save(update_fields=["is_paid", "claim"])


@transaction.atomic
def return_items(store, number, line_pk, *, was, quantity, can_resell, reason):
    """
    Record that some of a completed order came back. "was" is how many had come back when the
    vendor opened the page, so a double tap can't record it twice. Returns False if the order
    has changed since then. No money moves: the vendor gives any refund themselves.
    """
    order = store.orders.select_for_update().get(number=number)
    line = order.lines.get(pk=line_pk)
    if order.status != Order.Status.COMPLETED or line.returned != was or not 1 <= quantity <= line.kept:
        return False
    line.returns.create(quantity=quantity, can_resell=can_resell, reason=reason)
    line.returned += quantity
    if can_resell:
        ItemSize.objects.filter(pk=line.item_size_id).update(stock=F("stock") + quantity)
    else:
        line.spoiled += quantity
    line.save(update_fields=["returned", "spoiled"])
    order.returned_value += line.price * quantity
    if not order.lines.filter(returned__lt=F("quantity")).exists():
        order.status = Order.Status.RETURNED
    order.save(update_fields=["returned_value", "status"])
    return True
