"""
Adds up a vendor's sales.

- An order counts once the vendor confirms it. New orders might be a mistake or a
  joke, and cancelled ones never happened.
- Sales and profit leave out the delivery fee, because that usually goes to the rider.
- Returned items are taken off the day they were sold, not the day they came back. If one
  can't be sold again, what it cost is lost, so it still lowers the profit.
- The numbers come from the prices and costs copied into each order, so editing an
  item later never changes the past.
"""

from datetime import datetime, time, timedelta

from django.db.models import Case, Count, F, Max, Q, Sum, Value, When
from django.db.models.functions import TruncDate
from django.utils import timezone

from catalog.models import Item, LinkTap

from .models import Order, OrderItem

PERIODS = {"week": ("7 days", 7), "month": ("30 days", 30), "all": ("All time", None)}
NOT_COUNTED = [Order.Status.NEW, Order.Status.CANCELLED]

KEPT = F("quantity") - F("returned")
SOLD = Sum(KEPT, default=0)
SALES = Sum(F("price") * KEPT, default=0)
PROFIT = Sum((F("price") - F("cost")) * KEPT - F("cost") * F("spoiled"), default=0)


def first_day(period):
    """The first day of the period, with today as its last day. None means no limit."""
    days = PERIODS[period][1]
    return timezone.localdate() - timedelta(days=days - 1) if days else None


def _orders(store, period):
    return orders_since(store, first_day(period)).exclude(status__in=NOT_COUNTED)


def orders_since(store, day):
    """Every order from this day on, whatever its status. None means all of them."""
    if day is None:
        return store.orders.all()
    return store.orders.filter(created_at__gte=timezone.make_aware(datetime.combine(day, time.min)))


def totals(store, period):
    orders = _orders(store, period)
    lines = OrderItem.objects.filter(order__in=orders)
    sums = lines.aggregate(
        sales=SALES,
        profit=PROFIT,
        sold=SOLD,
        came_back=Sum("returned", default=0),
        came_back_value=Sum(F("price") * F("returned"), default=0),
        lost=Sum(F("cost") * F("spoiled"), default=0),
    )
    by_hand = lines.filter(order__by_hand=True).aggregate(sales=SALES, orders=Count("order", distinct=True))
    return {
        **sums,
        "orders": orders.exclude(status=Order.Status.RETURNED).count(),
        "by_hand": by_hand["orders"],
        "by_hand_sales": by_hand["sales"],
    }


def owed(store):
    """What customers still have to pay, delivery included. Not tied to a period: old debts matter most."""
    unpaid = store.orders.exclude(status__in=NOT_COUNTED).filter(is_paid=False)
    unpaid = unpaid.exclude(status=Order.Status.RETURNED)
    return unpaid.aggregate(total=Sum(F("total") - F("returned_value"), default=0), orders=Count("pk"))


def by_day(store, period):
    """Sales for every day of the period, quiet days included, ready to draw. None for all time."""
    first = first_day(period)
    if first is None:
        return None
    lines = OrderItem.objects.filter(order__in=_orders(store, period))
    sales = dict(lines.annotate(day=TruncDate("order__created_at")).values_list("day").annotate(sales=SALES))
    top = _round_up(max(sales.values(), default=0))
    days = [first + timedelta(days=n) for n in range(PERIODS[period][1])]
    days = [{"day": day, "sales": sales.get(day, 0), "height": round(sales.get(day, 0) * 100 / top, 1)} for day in days]
    return {"top": top, "middle": top / 2, "days": days}


def _round_up(amount):
    """The chart's top line: the next number out of 10, 20, 40, 60, 100, 200, 400 and so on."""
    size = 10
    while True:
        for step in (1, 2, 4, 6):
            if step * size >= amount:
                return step * size
        size *= 10


def by_item(store, period, most="profit"):
    lines = OrderItem.objects.filter(order__in=_orders(store, period))
    # Things that were never posted have no item, so their name keeps them apart.
    unposted = Case(When(item=None, then=F("name")), default=Value(""))
    rows = lines.values("item", unposted=unposted).annotate(title=Max("name"), sold=SOLD, sales=SALES, profit=PROFIT)
    rows = rows.exclude(sold=0, profit=0)  # Everything came back, and nothing was lost.
    rows = list(rows.order_by("-sold" if most == "sold" else "-profit", "-sales", "title")[:10])
    items = Item.everything.filter(store=store).in_bulk([row["item"] for row in rows if row["item"]])  # Deleted ones too.
    return [{**row, "item": items.get(row["item"])} for row in rows]


def by_app(store, period):
    """Link taps, orders and sales for each app. Apps with nothing to show are left out."""
    lines = OrderItem.objects.filter(order__in=_orders(store, period))
    kept_orders = Count("order", distinct=True, filter=~Q(order__status=Order.Status.RETURNED))
    by_hand = Count("order", distinct=True, filter=Q(order__by_hand=True) & ~Q(order__status=Order.Status.RETURNED))
    sold = {
        row["order__app"]: row
        for row in lines.values("order__app").annotate(orders=kept_orders, by_hand=by_hand, sales=SALES)
    }
    taps = LinkTap.objects.filter(item__store=store)
    if first_day(period):
        taps = taps.filter(day__gte=first_day(period))
    taps = dict(taps.values_list("app").annotate(Sum("count")))

    rows = [
        {
            "label": app.label,
            "taps": taps.get(app.value, 0),
            "orders": sold.get(app.value, {}).get("orders", 0),
            "by_hand": sold.get(app.value, {}).get("by_hand", 0),
            "sales": sold.get(app.value, {}).get("sales", 0),
        }
        for app in LinkTap.App
    ]
    rows = [row for row in rows if row["taps"] or row["orders"]]
    rows.sort(key=lambda row: (row["sales"], row["taps"]), reverse=True)
    best = max((row["sales"] for row in rows), default=0)
    for row in rows:
        row["width"] = round(row["sales"] * 100 / best) if best else 0
    return rows
