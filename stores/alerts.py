"""
Emails that tell a vendor someone ordered or asked for a better price.

They go only to an address the vendor has confirmed (see accounts/confirm.py), so never to a stranger.
They still leave out the customer's name, phone and address: those stay behind the login.
"""

from datetime import timedelta

from django.core.mail import send_mail
from django.db import transaction
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils import timezone

from accounts.limits import HOUR, allow
from catalog.templatetags.money import cedis
from catalog.kinds import size_words
from config.sites import vendor_link

# Stops someone from filling a vendor's inbox, and using up our emails, with fake orders.
MAX_AN_HOUR = 20


def _size(size):
    """Nothing for an item without sizes."""
    return [("Size", size)] if size_words(size) else []


def new_order(order):
    lines = order.lines.all()
    if len(lines) == 1:
        rows = [("Item", lines[0].name), *_size(lines[0].size), ("How many", lines[0].quantity)]
    else:
        rows = [(", ".join(filter(None, [line.name, size_words(line.size)])), f"{line.quantity} x {cedis(line.price)}") for line in lines]
    _send_later(
        order.store,
        subject=f"New order: {order.title}, {cedis(order.total)}",
        title="You have a new order",
        rows=[
            *rows,
            ("Total", cedis(order.total)),
            ("Payment", order.get_payment_display()),
        ],
        button="See the order",
        link=vendor_link(reverse("order_detail", args=[order.number])),
    )


def new_request(offer):
    _send_later(
        offer.store,
        subject=f"Price request: {offer.item.name}, {cedis(offer.asked)}",
        title="Someone asked for a better price",
        rows=[
            ("Item", offer.item.name),
            *_size(offer.item_size.size),
            ("Your price", cedis(offer.item.price)),
            ("They asked for", cedis(offer.asked)),
        ],
        button="Answer them",
        link=vendor_link(reverse("offers")),
    )


def payment_sent(order):
    """The customer says they've paid. Only the vendor can check that, so the email says so."""
    store, amount = order.store, cedis(order.claimed)
    if not store.email_alerts or not allow("paid email", store.pk, most=MAX_AN_HOUR, within=HOUR):
        return
    subject = f"Payment to check: order {order.number}, {amount}"
    context = {
        "store": store,
        "title": f"A customer says they sent {amount}",
        "rows": [("Order", order.number), ("Item", order.title), ("Amount", amount)],
        "warning": "Check your Mobile Money before you send the order. Only trust what your own account shows.",
        "button": "Check and answer",
        "link": vendor_link(reverse("order_detail", args=[order.number])),
        "settings_link": vendor_link(reverse("store_edit")),
    }
    transaction.on_commit(lambda: _email(store, subject, context), robust=True)


def payment_changed(store):
    """
    Whoever changes this number gets the customers' money. So the owner always hears about it, even
    with order emails turned off, in case someone else got into their account.
    """
    number = f"{store.get_momo_network_display()}, ending in {store.momo_number[-4:]}" if store.momo_number else "None"
    context = {
        "store": store,
        "title": "Your Mobile Money details changed",
        "rows": [("Customers now pay to", number)],
        "warning": "If this wasn't you, reset your password now, then put the right number back.",
        "button": "Check your details",
        "link": vendor_link(reverse("store_edit")),
    }
    if allow("payment email", store.pk, most=10, within=HOUR):
        transaction.on_commit(lambda: _email(store, "Your Mobile Money details changed", context), robust=True)


def shop_closed(store):
    """We closed this shop to customers. The vendor hears it from us, with a way to answer."""
    context = {
        "store": store,
        "title": "Your shop is closed to customers",
        "rows": [("Shop", store.name)],
        "warning": "We did this because of our rules for sellers. You can still log in and finish your orders.",
        "button": "How to reach us",
        "link": vendor_link(reverse("contact")),
    }
    transaction.on_commit(lambda: _email(store, "Your shop is closed to customers", context), robust=True)


def _send_later(store, *, subject, **details):
    """
    Wait until the order is safely saved, and nobody else is waiting on it, before sending.
    With robust=True, a problem here can never undo the order or show the customer an error.
    """
    if store.email_alerts and store.owner.email_confirmed_at:
        transaction.on_commit(lambda: _send(store, subject, details), robust=True)


def _send(store, subject, details):
    an_hour_ago = timezone.now() - timedelta(hours=1)
    recent = store.orders.filter(by_hand=False, created_at__gte=an_hour_ago).count()
    recent += store.offers.filter(created_at__gte=an_hour_ago).count()
    if recent > MAX_AN_HOUR:
        return
    _email(store, subject, {"store": store, "settings_link": vendor_link(reverse("store_edit")), **details})


def _email(store, subject, context):
    if not store.owner.email_confirmed_at:
        return
    send_mail(
        " ".join(subject.split()),
        render_to_string("emails/alert.txt", context),
        None,  # Our own address, from settings.
        [store.owner.email],
        html_message=render_to_string("emails/alert.html", context),
        fail_silently=True,  # The reason is in the logs. See config/email.py.
    )
