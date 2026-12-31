"""
A vendor's orders as a CSV file, which Excel and Google Sheets both open.

There's one row for each item in an order. Amounts that belong to the whole order, such as delivery,
are only on its first row, so adding up a column gives the right answer. Adding up "Sales" or
"Profit" gives the same total as the Sales page.
"""

import csv

from django.http import HttpResponse
from django.utils import timezone

from .reports import NOT_COUNTED

COLUMNS = [
    "Order", "Date", "Status", "Added by you", "Customer", "Phone", "Delivery area", "Address", "Message", "Came from",
    "Item", "Size", "Quantity", "Returned", "Your price", "Price paid", "Cost", "Sales", "Profit",
    "Delivery fee", "Order total", "Paid so far", "Still owed", "Paid", "Payment",
]  # fmt: skip


def orders_file(store, period):
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    name = f"{store.slug}-orders-{timezone.localdate():%Y-%m-%d}.csv"
    response["Content-Disposition"] = f'attachment; filename="{name}"'
    response.write("\ufeff")  # Tells Excel how to read letters such as ɛ and ɔ.
    writer = csv.writer(response)
    writer.writerow(COLUMNS)
    orders = store.orders.filter(period.filter("created_at")).select_related("customer").prefetch_related("lines")
    for order in orders:
        for place, line in enumerate(order.lines.all()):
            writer.writerow([safe_cell(value) for value in _row(order, line, first=place == 0)])
    return response


def _row(order, line, first):
    counted = order.status not in NOT_COUNTED
    owed = order.left if counted and order.status != order.Status.RETURNED else 0
    given = order.paid_amount or (order.after_returns if order.is_paid else 0)
    return [
        order.number,
        f"{timezone.localtime(order.created_at):%Y-%m-%d}",
        order.get_status_display(),
        "Yes" if order.by_hand else "No",
        order.name,
        phone_text(order.customer.phone) if order.customer else "",
        order.zone_name,
        order.address,
        order.note,
        order.get_app_display(),
        line.name,
        line.size,
        line.quantity,
        line.returned,
        line.listed_price,
        line.price,
        line.cost,
        line.price * line.kept if counted else 0,
        (line.price - line.cost) * line.kept - line.cost * line.spoiled if counted else 0,
        *([order.fee, order.total, given, owed] if first else ["", "", "", ""]),
        "Yes" if order.is_paid else "Part" if order.paid_amount else "No",
        order.paid_with if order.payment else "",
    ]


def phone_text(number):
    """Without a plus sign at the start, and with spaces, so a spreadsheet keeps every digit."""
    if number.startswith("+233") and len(number) == 13:
        return f"0{number[4:6]} {number[6:9]} {number[9:]}"
    return f"00 {number.lstrip('+')}"


def safe_cell(value):
    """
    Customers type their own name and address. A spreadsheet runs text starting with one of these
    signs as a formula, which could leak the vendor's data, so we put a ' in front to keep it as text.
    """
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠")):
        return f"'{value}"
    return value
