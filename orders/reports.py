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

from dataclasses import replace
from datetime import timedelta

from django.db.models import Case, Count, F, Max, Q, Sum, Value, When
from django.db.models.functions import ExtractHour, TruncDate
from django.utils import timezone

from catalog.models import Item, LinkTap
from offers.models import PriceRequest

from .models import Order, OrderItem

NOT_COUNTED = [Order.Status.NEW, Order.Status.CANCELLED]
UNPAID = ~Q(status__in=[*NOT_COUNTED, Order.Status.RETURNED]) & Q(is_paid=False)
LEFT = F("total") - F("returned_value") - F("paid_amount")  # Only means something for UNPAID orders.
LATE_AFTER = timedelta(days=3)  # When nobody agreed on paying later.

KEPT = F("quantity") - F("returned")
SOLD = Sum(KEPT, default=0)
SALES = Sum(F("price") * KEPT, default=0)
PROFIT = Sum((F("price") - F("cost")) * KEPT - F("cost") * F("spoiled"), default=0)

ENOUGH_ORDERS, ENOUGH_VIEWS = 5, 50  # Below these, a percentage or a ranking says more than we know.


def _orders(store, period):
    return store.orders.filter(period.filter("created_at")).exclude(status__in=NOT_COUNTED)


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
    count = orders.exclude(status=Order.Status.RETURNED).count()
    return {
        **sums,
        "orders": count,
        "average": round(sums["sales"] / count) if count else 0,
        "by_hand": by_hand["orders"],
        "by_hand_sales": by_hand["sales"],
    }


def compare(store, period, now):
    """
    How it went against the same number of days before. None if the shop wasn't here for all of those,
    because half a period would make any shop look like it's growing.
    """
    before = period.before
    if before is None or _began(store) > before.first:
        return None
    then = totals(store, before)
    changes = {key: _change(now[key], then[key], then["orders"]) for key in ("sales", "profit", "orders", "average")}
    return {"days": period.length, **changes}


def visits(store, period, change=None):
    """
    How many times people opened an item, and how many of every 100 became an order. Orders the vendor
    added by hand are left out, because nobody opened a link for those.
    """
    now = _visits(store, period)
    found = {"views": now["views"], "rate": now["rate"], "views_change": None, "rate_change": None}
    if change:
        then = _visits(store, period.before)
        found["views_change"] = _change(now["views"], then["views"], ENOUGH_ORDERS if then["views"] >= ENOUGH_VIEWS else 0)
        if now["rate"] is not None and then["rate"] is not None:
            by = round(now["rate"] - then["rate"], 1)
            found["rate_change"] = {"by": abs(by), "way": "up" if by > 0 else "down" if by < 0 else "same"}
    return found


def _visits(store, period):
    views = LinkTap.objects.filter(period.filter_days("day"), item__store=store).aggregate(n=Sum("count", default=0))["n"]
    bought = _orders(store, period).filter(by_hand=False).exclude(status=Order.Status.RETURNED).count()
    return {"views": views, "rate": round(bought * 100 / views, 1) if views >= ENOUGH_VIEWS and bought <= views else None}


def compares_from(store, period):
    """The day a young shop first gets a comparison. Only for periods that move along with today."""
    if period.key not in ("today", "week", "month"):
        return None
    day = _began(store) + timedelta(days=2 * period.length - 1)
    return day if day > timezone.localdate() else None


def _began(store):
    first = store.orders.exclude(status__in=NOT_COUNTED).order_by("created_at").values_list("created_at", flat=True)[:1]
    return min(timezone.localdate(moment) for moment in [store.created_at, *first])


def _change(now, then, orders):
    by = now - then
    percent = round(abs(by) * 100 / then) if then > 0 and orders >= ENOUGH_ORDERS else None
    return {"by": abs(by), "way": "up" if by > 0 else "down" if by < 0 else "same", "percent": percent}


def owed(store):
    """What customers still have to pay, delivery included. Not tied to a period: old debts matter most."""
    sums = store.orders.filter(UNPAID).aggregate(
        left=Sum(LEFT, default=0),
        orders=Count("pk"),
        late=Sum(LEFT, filter=late(), default=0),
        late_orders=Count("pk", filter=late()),
    )
    return {"total": sums.pop("left"), **sums}


def late():
    """
    Past the day the vendor and customer agreed on, or old with nothing agreed. Credit without a
    day is never late.
    """
    waited = Q(on_credit=False, created_at__lt=timezone.now() - LATE_AFTER)
    return UNPAID & (Q(pay_by__lt=timezone.localdate()) | waited)


def chart(store, period, with_before=False):
    """
    Sales along the period, quiet days included, ready to draw. One day is drawn by the hour, and long
    periods by week or by month.
    """
    first = period.first or _began(store)
    days = (period.last - first).days + 1
    if days == 1:
        return _hours(store, period, with_before)
    each = "day" if days <= 62 else "week" if days <= 190 else "month"
    starts = _starts(first, period.last, each)
    sales = _place(store, period, first, each, len(starts))
    before = _place(store, period.before, period.before.first, each, len(starts)) if with_before else None
    top = _round_up(max([*sales, *(before or [])]))
    points = []
    for n, start in enumerate(starts):
        end = starts[n + 1] - timedelta(days=1) if n + 1 < len(starts) else period.last
        points.append({
            "label": f"{start:%-d %b}" if each == "day" else f"{start:%-d %b} to {end:%-d %b}",
            "sales": sales[n],
            "height": _height(sales[n], top),
            "before": before[n] if before else None,
        })  # fmt: skip
    return {
        "each": each, "top": top, "middle": top / 2, "days": points, "first": first, "last": period.last,
        "ticks": _ticks([f"{start:%-d %b}" for start in starts]),
        "line": _line(sales, top), "area": _area(_line(sales, top)), "line_before": _line(before, top) if before else "",
    }  # fmt: skip


def _hours(store, period, with_before):
    """One day, from midnight to midnight. Today's line stops at this hour, because the rest hasn't happened."""
    now = timezone.localtime()
    until = now.hour + 1 if period.last == now.date() else 24
    sales = _by_hour(store, period)
    # Yesterday is drawn to its end, so the vendor can see what usually comes later in the day.
    before = _by_hour(store, replace(period.before, until=None)) if with_before else None
    top = _round_up(max([*sales, *(before or [])]))
    points = [
        {"label": f"{_clock(n)} to {_clock(n + 1)}", "sales": sales[n], "height": _height(sales[n], top),
         "before": before[n] if before else None, "ahead": n >= until}
        for n in range(24)
    ]  # fmt: skip
    return {
        "each": "hour", "top": top, "middle": top / 2, "days": points, "first": period.last, "last": period.last,
        "ticks": _ticks([_clock(n) for n in range(24)]),
        "line": _line(sales, top, until), "area": _area(_line(sales, top, until)), "line_before": _line(before, top) if before else "",
    }  # fmt: skip


def _by_hour(store, period):
    lines = OrderItem.objects.filter(order__in=_orders(store, period))
    hours = dict(lines.annotate(hour=ExtractHour("order__created_at")).values_list("hour").annotate(sales=SALES))
    return [hours.get(n, 0) for n in range(24)]


def _clock(hour):
    return f"{hour % 12 or 12} {'AM' if hour % 24 < 12 else 'PM'}"


def _ticks(names):
    """Up to four names for the line under the chart, each with how far along it goes."""
    step = max(1, -(-len(names) // 4))
    return [(names[n], round((n + 0.5) * 100 / len(names), 2)) for n in range(0, len(names), step)]


def _starts(first, last, each):
    """The first day of every part of the chart."""
    if each != "month":
        return [first + timedelta(days=n) for n in range(0, (last - first).days + 1, 7 if each == "week" else 1)]
    months = range(first.year * 12 + first.month, last.year * 12 + last.month)  # Counts from the month after.
    return [first, *(first.replace(year=n // 12, month=n % 12 + 1, day=1) for n in months)]


def _place(store, period, first, each, size):
    """Sales in each part of the chart."""
    lines = OrderItem.objects.filter(order__in=_orders(store, period))
    parts = [0] * size
    for day, sales in lines.annotate(day=TruncDate("order__created_at")).values_list("day").annotate(sales=SALES):
        if each == "month":
            n = (day.year - first.year) * 12 + day.month - first.month
        else:
            n = (day - first).days // (7 if each == "week" else 1)
        parts[min(n, size - 1)] += sales  # The months before can touch one month more.
    return parts


def _height(sales, top):
    return round(float(sales) * 100 / top, 1)


def _line(amounts, top, until=None):
    """
    A smooth SVG path in a box of 100 by 100, with each amount in the middle of its part. The curve is
    flat at every high and low, so it never draws more or less than what was really sold.
    """
    wide = 100 / len(amounts)
    dots = [((n + 0.5) * wide, 100 - _height(each, top)) for n, each in enumerate(amounts)][:until]
    path = f"M0,{dots[0][1]:.1f}H{dots[0][0]:.2f}"
    slopes = [_slope(dots, n) for n in range(len(dots))]
    for n in range(1, len(dots)):
        (x0, y0), (x1, y1) = dots[n - 1], dots[n]
        third = (x1 - x0) / 3
        path += f"C{x0 + third:.2f},{y0 + slopes[n - 1] * third:.1f} {x1 - third:.2f},{y1 - slopes[n] * third:.1f} {x1:.2f},{y1:.1f}"
    return path if until and until < len(amounts) else f"{path}H100"


def _area(path):
    """The same path, closed along the bottom."""
    return f"{path}V100H0Z"


def _slope(dots, n):
    """How steep the curve is at a dot. The mean that keeps it between its neighbours (Fritsch and Carlson)."""
    if n in (0, len(dots) - 1):
        return 0
    (x0, y0), (x1, y1), (x2, y2) = dots[n - 1 : n + 2]
    before, after = (y1 - y0) / (x1 - x0), (y2 - y1) / (x2 - x1)
    return 2 * before * after / (before + after) if before * after > 0 else 0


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
    taps = LinkTap.objects.filter(period.filter_days("day"), item__store=store)
    taps = dict(taps.values_list("app").annotate(Sum("count")))

    rows = [
        {
            "app": app.value,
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


def best_app(rows):
    """Which app's views turn into orders most often, and which least. None unless both have enough behind them."""
    rated = [
        {**row, "bought": row["orders"] - row["by_hand"]}
        for row in rows
        if row["taps"] >= ENOUGH_VIEWS and row["app"] not in (LinkTap.App.OTHER, LinkTap.App.SHOP, LinkTap.App.MARKET)
    ]
    rated.sort(key=lambda row: row["bought"] / row["taps"], reverse=True)
    if len(rated) < 2 or rated[0]["bought"] < ENOUGH_ORDERS:
        return None
    best, worst = rated[0], rated[-1]
    if not worst["bought"]:
        return {"best": best, "worst": worst, "times": None}
    times = (best["bought"] / best["taps"]) / (worst["bought"] / worst["taps"])
    return {"best": best, "worst": worst, "times": round(times)} if times >= 1.5 else None


def buyers(store, period):
    """Who bought in the period, and how many of them have ordered more than once by the end of it."""
    kept = store.orders.exclude(status__in=[*NOT_COUNTED, Order.Status.RETURNED])
    now = kept.filter(period.filter("created_at"))
    so_far = kept.filter(replace(period, first=None).filter("created_at"), customer__in=now.values("customer"))
    again = so_far.values("customer").annotate(orders=Count("pk")).filter(orders__gt=1).count()
    total = now.exclude(customer=None).values("customer").distinct().count()
    return {"total": total, "again": again, "once": total - again, "no_phone": now.filter(customer=None).count()}


def bargaining(store, period):
    """Price requests made in the period, and what came of them."""
    asked = PriceRequest.objects.filter(period.filter("created_at"), store=store)
    lines = OrderItem.objects.filter(order__offer__in=asked).exclude(order__status__in=NOT_COUNTED)
    sums = lines.aggregate(
        sales=SALES,
        off=Sum((F("listed_price") - F("price")) * KEPT, default=0),
        bought=Count("order", distinct=True, filter=~Q(order__status=Order.Status.RETURNED)),
    )
    return {"asked": asked.count(), **sums}
