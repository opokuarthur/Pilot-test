"""
A vendor's customers, and what each has bought.

It follows the same rules as Sales (see reports.py): an order counts once the vendor confirms it,
returns are taken off, and the delivery fee is left out. So the two pages always agree.
"""

import re

from django.db.models import Count, F, Max, Min, Q, Sum, Value
from django.db.models.functions import Coalesce

from .models import Order
from .reports import NOT_COUNTED

BOUGHT = ~Q(orders__status__in=NOT_COUNTED)
KEPT = BOUGHT & ~Q(orders__status=Order.Status.RETURNED)
NOTHING = Value(0, output_field=Order._meta.get_field("total"))

SORTS = {"latest": ("Latest", "-last_order"), "most": ("Bought most", "-spent"), "owing": ("Owing", "-owes")}


def find_customers(store):
    """
    Everyone who has bought from this store. Someone whose only orders are new or cancelled isn't
    here yet, so fake orders never fill the list.
    """
    return store.customers.annotate(
        order_count=Count("orders", filter=KEPT),
        spent=_add_up(F("orders__total") - F("orders__fee") - F("orders__returned_value"), BOUGHT),
        owes=_add_up(F("orders__total") - F("orders__returned_value") - F("orders__paid_amount"), KEPT & Q(orders__is_paid=False)),
        first_order=Min("orders__created_at", filter=BOUGHT),
        last_order=Max("orders__created_at", filter=BOUGHT),
    )


def _add_up(amount, which):
    return Coalesce(Sum(amount, filter=which), NOTHING)


def search(customers, words):
    """By name or phone."""
    match = Q(name__icontains=words)
    digits = re.sub(r"\D", "", words)
    if len(digits) >= 4:
        # Phones are saved as +233555550142, but people type 055 555 0142.
        match |= Q(phone__contains=digits.removeprefix("0"))
    return customers.filter(match)
