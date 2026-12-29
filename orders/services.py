"""
The steps that change orders and stock.

Each one runs inside a transaction: either everything in it happens, or
nothing does. select_for_update makes a second person wait their turn, so two
customers can't both take the last item.
"""

from django.db import transaction
from django.db.models import F, Max

from catalog.models import ItemSize
from offers.models import PriceRequest
from stores.models import Store

from .models import Customer, Order, OrderItem

MAX_WAITING_ORDERS = 5


class CannotOrder(Exception):
    """Holds a message we can show to the customer."""


@transaction.atomic
def place_order(
    *, item, size_id, quantity, price_shown, form_key, name, phone, zone, address, note, payment, app, offer=None
):
    # Everyone who wants this size waits here until the order before them is done.
    size = ItemSize.objects.select_for_update().filter(pk=size_id, item=item).first()

    earlier = Order.objects.filter(form_key=form_key, store=item.store).first()
    if earlier:
        return earlier  # The customer tapped twice.

    if size is None:  # The seller has just deleted the item, or this size.
        raise CannotOrder("Sorry, this is no longer available.")
    item.refresh_from_db()
    if not item.is_published or size.stock == 0:
        raise CannotOrder("Sorry, this has just sold out.")
    if quantity > size.stock:
        raise CannotOrder(f"Only {size.stock} left. Please choose a smaller quantity.")

    price = item.price
    if offer:
        # Lock the request too, so an agreed price can only be used once.
        offer = PriceRequest.objects.select_for_update().get(pk=offer.pk)
        if not offer.can_order or offer.item_size_id != size.pk or quantity != 1:
            raise CannotOrder("This agreed price can't be used any more.")
        price = offer.price
    if price_shown != price:
        raise CannotOrder("The price has just changed. Please check it and order again.")

    # Locking the store makes order numbers count up without gaps or repeats.
    store = Store.objects.select_for_update().get(pk=item.store_id)
    customer, _ = Customer.objects.get_or_create(store=store, phone=phone, defaults={"name": name})
    # Stops one person from tying up all the stock with orders that aren't real.
    if customer.orders.filter(status=Order.Status.NEW).count() >= MAX_WAITING_ORDERS:
        raise CannotOrder("You have several orders waiting already. Please message the seller first.")

    last = store.orders.aggregate(last=Max("number"))["last"] or 1000
    fee = zone.fee if zone else 0
    order = Order.objects.create(
        store=store,
        customer=customer,
        number=last + 1,
        form_key=form_key,
        payment=payment,
        app=app,
        name=name,
        zone_name=zone.name if zone else "",
        address=address,
        note=note,
        fee=fee,
        total=price * quantity + fee,
    )
    OrderItem.objects.create(
        order=order,
        item=item,
        item_size=size,
        name=item.name,
        size=size.size,
        listed_price=item.price,
        price=price,
        cost=item.cost,
        quantity=quantity,
    )
    if offer:
        offer.status, offer.order = PriceRequest.Status.ORDERED, order
        offer.save(update_fields=["status", "order"])
    size.stock -= quantity
    size.save(update_fields=["stock"])
    return order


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
    for line in order.lines.all():
        ItemSize.objects.filter(pk=line.item_size_id).update(stock=F("stock") + line.quantity)
    return True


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
