"""
What the vendor could do next, worked out from the last 30 days.

Each one needs enough behind it to mean something. A new shop with three orders gets no advice,
rather than a guess that sounds like a fact.
"""

from datetime import timedelta

from django.db.models import Count, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.urls import reverse
from django.utils import timezone

from catalog.models import ItemSize, LinkTap
from catalog.templatetags.money import cedis

from .models import Order, OrderItem
from .periods import period
from .reports import KEPT, NOT_COUNTED, UNPAID

SELLS_WELL, NEARLY_GONE = 3, 2
MANY_VIEWS, VIEWS_FOR_EACH_ORDER = 50, 100
LATE_AFTER = timedelta(days=3)


def what_next(store):
    items = _items(store)
    looked_at = list(_looked_at(items))
    quiet = items.exclude(pk__in=[each["item"].pk for each in looked_at])  # Said once is enough.
    return [*_stock(items), *_late(store), *looked_at, *_not_selling(quiet)]


def _items(store):
    """What customers can see, with its last 30 days."""
    month = period("month")
    lines = OrderItem.objects.filter(month.filter("order__created_at"), item=OuterRef("pk"))
    lines = lines.exclude(order__status=Order.Status.CANCELLED).values("item")
    views = LinkTap.objects.filter(month.filter_days("day"), item=OuterRef("pk")).values("item")
    left = ItemSize.objects.filter(item=OuterRef("pk")).values("item")
    items = store.items.filter(is_published=True).annotate(
        sold=Coalesce(Subquery(lines.exclude(order__status__in=NOT_COUNTED).annotate(n=Sum(KEPT)).values("n")), 0),
        ordered=Coalesce(Subquery(lines.annotate(n=Count("order", distinct=True)).values("n")), 0),
        views=Coalesce(Subquery(views.annotate(n=Sum("count")).values("n")), 0),
        left=Coalesce(Subquery(left.annotate(n=Sum("stock")).values("n")), 0),
    )
    return items


def _stock(items):
    for item in items.filter(sold__gte=SELLS_WELL, left__lte=NEARLY_GONE).order_by("-sold", "pk")[:2]:
        yield {
            "item": item,
            "title": f"{item.name} is {'almost finished' if item.left else 'sold out'}",
            "text": f"{item.sold} sold in 30 days" + (f", {item.left} left." if item.left else "."),
            "link": "Add stock",
            "url": reverse("item_restock", args=[item.pk]),
        }


def _late(store):
    late = store.orders.filter(UNPAID, created_at__lt=timezone.now() - LATE_AFTER)
    sums = late.aggregate(owed=Sum(F("total") - F("returned_value"), default=0), orders=Count("pk"))
    count, first = sums["orders"], late.order_by("created_at").first()
    if first:
        days = (timezone.localdate() - timezone.localdate(first.created_at)).days
        yield {
            "count": count,
            "title": f"{count} order{'' if count == 1 else 's'} still not paid",
            "text": f"{cedis(sums['owed'])} in total. The oldest is from {days} days ago.",
            "link": "See the oldest",
            "url": reverse("order_detail", args=[first.number]),
        }


def _looked_at(items):
    few = items.filter(views__gte=MANY_VIEWS, left__gt=0, ordered__lte=F("views") / VIEWS_FOR_EACH_ORDER)
    for item in few.order_by("-views", "pk")[:1]:
        orders = f"{item.ordered} order{'' if item.ordered == 1 else 's'}" if item.ordered else "no orders"
        yield {
            "item": item,
            "title": f"Many people look at {item.name}, few buy it",
            "text": f"{item.views:,} views and {orders} in 30 days. Try a new photo or price.",
            "link": "Edit item",
            "url": reverse("item_edit", args=[item.pk]),
        }


def _not_selling(items):
    month_ago = timezone.now() - timedelta(days=30)
    quiet = items.filter(created_at__lt=month_ago, left__gt=0, ordered=0).annotate(tied_up=F("cost") * F("left"))
    quiet = list(quiet.order_by("-tied_up", "pk"))
    if quiet:
        count, money = len(quiet), sum(item.tied_up for item in quiet)
        yield {
            "count": count,
            "title": f"{count} item{' hasn' if count == 1 else 's haven'}'t sold in 30 days",
            "text": f"You spent {cedis(money)} on what's left. {quiet[0].name} is the biggest part."
            if count > 1
            else f"You spent {cedis(money)} on the {quiet[0].name} you have left.",
            "link": "Share again",
            "url": reverse("item_share", args=[quiet[0].pk]),
        }
