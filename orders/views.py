"""Pages where a vendor handles their orders."""

import re

from django.contrib import messages
from django.core.paginator import Paginator
from django.db.models import Count, Exists, F, OuterRef, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from catalog.templatetags.money import cedis
from config.sites import customer_link
from stores.access import vendor_page
from stores.phones import whatsapp_link

from . import reports, services
from .advice import what_next
from .customers import SORTS, find_customers
from .customers import search as search_customers
from .download import orders_file
from .forms import AddOrderForm, CreditForm, PaymentForm, ReturnForm
from .models import Order, OrderItem
from .periods import PERIODS, read_period

Status = Order.Status
TABS = {
    "all": ("All", Q()),
    "new": ("New", Q(status=Status.NEW)),
    "payments": ("Check payment", Q(claim=Order.Claim.SENT)),
    "processing": ("Processing", Q(status__in=[Status.CONFIRMED, Status.ON_THE_WAY])),
    "past": ("Past", Q(status__in=[Status.COMPLETED, Status.CANCELLED, Status.RETURNED])),
}


@vendor_page
def orders(request):
    show = request.GET.get("show")
    show = show if show in TABS else "all"
    search = request.GET.get("q", "")[:80].strip()
    found = _search(request.store.orders, search) if search else request.store.orders.all()
    counts = found.aggregate(**{key: Count("pk", filter=each) for key, (_, each) in TABS.items()})
    found = found.filter(TABS[show][1]).prefetch_related("lines__item")
    context = {
        "page": Paginator(found, 30).get_page(request.GET.get("page")),
        "tabs": [{"key": key, "label": label, "count": counts[key]} for key, (label, _) in TABS.items()
                 if key != "payments" or counts[key] or show == key],
        "show": show,
        "search": search,
    }
    return render(request, "orders/orders.html", context)


def _search(orders, words):
    """By the customer's name or phone, the item, or the order number."""
    has_item = OrderItem.objects.filter(order=OuterRef("pk"), name__icontains=words)
    match = Q(name__icontains=words) | Exists(has_item)
    digits = re.sub(r"\D", "", words)
    if digits and len(digits) < 9:
        match |= Q(number=digits)
    if len(digits) >= 4:
        # Phones are saved as +233555550142, but people type 055 555 0142.
        match |= Q(customer__phone__contains=digits.removeprefix("0"))
    return orders.filter(match)


@vendor_page
def order_download(request):
    return orders_file(request.store, read_period(request.GET, default="all"))


@vendor_page
def customers(request):
    sort = request.GET.get("sort")
    sort = sort if sort in SORTS else "latest"
    search = request.GET.get("q", "")[:80].strip()
    found = find_customers(request.store).filter(last_order__isnull=False)
    if search:
        found = search_customers(found, search)
    total, owing = found.count(), found.filter(owes__gt=0)
    counts = {"latest": total, "most": total, "owing": owing.count()}
    if sort == "owing":
        found = owing
    context = {
        "page": Paginator(found.order_by(SORTS[sort][1], "-last_order", "-pk"), 30).get_page(request.GET.get("page")),
        "tabs": [{"key": key, "label": label, "count": counts[key]} for key, (label, _) in SORTS.items()],
        "sort": sort,
        "search": search,
        "total": total,
        "no_phone": request.store.orders.filter(customer=None).exclude(status__in=reports.NOT_COUNTED).count(),
    }
    return render(request, "orders/customers.html", context)


@vendor_page
def customer_detail(request, pk):
    customer = get_object_or_404(find_customers(request.store), pk=pk)
    orders = customer.orders.prefetch_related("lines__item")
    first_name = f" {customer.name.split()[0]}" if customer.name.strip() else ""
    context = {
        "customer": customer,
        "page": Paginator(orders, 20).get_page(request.GET.get("page")),
        "whatsapp_url": whatsapp_link(customer.phone, f"Hello{first_name}, this is {request.store.name}. "),
    }
    return render(request, "orders/customer.html", context)


@vendor_page
def sales(request):
    store, period = request.store, read_period(request.GET, default="week")
    most = "sold" if request.GET.get("most") == "sold" else "profit"
    totals = reports.totals(store, period)
    change = reports.compare(store, period, totals)
    apps = reports.by_app(store, period)
    context = {
        "periods": PERIODS,
        "period": period,
        "today": timezone.localdate(),
        "most": most,
        "totals": totals,
        "change": change,
        "compares_from": None if change else reports.compares_from(store, period),
        "owed": reports.owed(store),
        "chart": reports.chart(store, period, with_before=bool(change)),
        "visits": reports.visits(store, period, change),
        "advice": what_next(store),
        "items": reports.by_item(store, period, most),
        "apps": apps,
        "best_app": reports.best_app(apps),
        "buyers": reports.buyers(store, period),
        "bargaining": reports.bargaining(store, period),
    }
    return render(request, "orders/sales.html", context)


@vendor_page
def order_add(request):
    """First, which item was it?"""
    search = request.GET.get("q", "")[:80].strip()
    items = request.store.items.prefetch_related("sizes")
    if search:
        items = items.filter(name__icontains=search)
    page = Paginator(items, 24).get_page(request.GET.get("page"))
    return render(request, "orders/order_add.html", {"page": page, "search": search})


@vendor_page
def order_add_details(request, pk=None):
    """Then the rest. Without a pk, it's something they never posted."""
    item = get_object_or_404(request.store.items, pk=pk) if pk else None
    form = AddOrderForm(request.POST or None, item=item)
    if request.method == "POST" and form.is_valid():
        try:
            order = services.add_order(request.store, **form.details())
        except services.CannotOrder as problem:
            form.add_error(None, str(problem))
        else:
            messages.success(request, "Order added. It counts in your sales now.")
            return redirect("order_detail", order.number)
    return render(request, "orders/order_add_details.html", {"form": form, "item": item})


@require_POST
@vendor_page
def order_delete(request, number):
    get_object_or_404(request.store.orders, number=number)
    if not services.delete_order(request.store, number):
        messages.warning(request, "This order can't be deleted.")
        return redirect("order_detail", number)
    messages.success(request, f"Order {number} is deleted.")
    return redirect("orders")


@vendor_page
def order_detail(request, number):
    return _show_order(request, number)


def _show_order(request, number, **forms):
    """The order's page. "forms" holds one that was sent with a mistake in it."""
    order = get_object_or_404(request.store.orders.select_related("customer"), number=number)
    link = customer_link(request, order.get_absolute_url())
    hello = f"Hello {order.name}, this is {request.store.name} about your order {order.number}.\n{link}"
    lines = order.lines.select_related("item").prefetch_related("returns")
    can_return = order.status == Order.Status.COMPLETED
    context = {
        "order": order,
        "lines": lines,
        "returns": [each for line in lines for each in line.returns.all()],
        "return_forms": [ReturnForm(line=line, auto_id=f"return-{line.pk}-%s") for line in lines if can_return and line.kept],
        "whatsapp_url": whatsapp_link(order.customer.phone, hello) if order.customer else "",
        "payments": order.payments.all(),
        "remind_url": _remind(request, order),
        "payment_form": PaymentForm(order=order),
        "credit_form": CreditForm(order=order),
        **forms,
    }
    return render(request, "orders/order_detail.html", context)


def _remind(request, order):
    """Opens WhatsApp with a polite reminder. The vendor reads it and sends it themselves."""
    if not order.customer or not order.can_receive:
        return ""
    first_name = f" {order.name.split()[0]}" if order.name.strip() else ""
    paid = f"You've paid {cedis(order.paid_amount)} and {cedis(order.left)} is left" if order.paid_amount else (
        f"{cedis(order.left)} is still to pay"
    )  # fmt: skip
    day = f", which was due on {order.pay_by:%-d %B}" if order.is_late else f", to pay by {order.pay_by:%-d %B}" if order.pay_by else ""
    link = customer_link(request, order.get_absolute_url())
    message = (
        f"Hello{first_name}, this is {request.store.name}. A small reminder about your order {order.number}, "
        f"{order.title}. {paid}{day}. You can see it here:\n{link}\nThank you."
    )
    return whatsapp_link(order.customer.phone, message)


@vendor_page
def owing(request):
    """Every order that still has money to come, the most urgent first."""
    show = request.GET.get("show")
    show = show if show in ("late", "credit") else "all"
    unpaid = request.store.orders.filter(reports.UNPAID)
    credit = Q(on_credit=True) | Q(paid_amount__gt=0)
    owed = reports.owed(request.store)
    found = unpaid.filter({"all": Q(), "late": reports.late(), "credit": credit}[show])
    found = found.select_related("customer").prefetch_related("lines__item")
    page = Paginator(found.order_by(F("pay_by").asc(nulls_last=True), "created_at", "pk"), 30)
    page = page.get_page(request.GET.get("page"))
    for order in page:
        order.remind_url = _remind(request, order)
    context = {
        "page": page,
        "owed": owed,
        "show": show,
        "tabs": [("all", "All", owed["orders"]), ("late", "Late", owed["late_orders"]),
                 ("credit", "On credit", unpaid.filter(credit).count())],
    }  # fmt: skip
    return render(request, "orders/owing.html", context)


@require_POST
@vendor_page
def order_move(request, number):
    get_object_or_404(request.store.orders, number=number)
    if not services.move_order(request.store, number, expected=request.POST.get("status")):
        messages.warning(request, "This order had already changed. Here is how it looks now.")
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_cancel(request, number):
    get_object_or_404(request.store.orders, number=number)
    if services.cancel_order(request.store, number):
        messages.success(request, "Order cancelled. The items are back in stock.")
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_paid(request, number):
    get_object_or_404(request.store.orders, number=number)
    services.set_paid(request.store, number, request.POST.get("paid"))
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_payment(request, number):
    order = get_object_or_404(request.store.orders, number=number)
    form = PaymentForm(request.POST, order=order)
    if order.can_receive and not form.is_valid():
        return _show_order(request, number, payment_form=form)
    if order.can_receive and services.add_payment(request.store, number, **form.cleaned_data):
        order.refresh_from_db()
        left = f"{cedis(order.left)} left." if order.left else "It's all paid now."
        messages.success(request, f"{cedis(form.cleaned_data['amount'])} added. {left}")
    else:
        messages.warning(request, "Nothing was added, because this order had changed. Here is how it looks now.")
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_payment_remove(request, number):
    order = get_object_or_404(request.store.orders, number=number)
    pk = request.POST.get("payment", "")
    payment = get_object_or_404(order.payments, pk=pk if pk.isascii() and pk.isdigit() and len(pk) < 19 else 0)
    services.remove_payment(request.store, number, payment.pk)
    messages.success(request, f"The payment of {cedis(payment.amount)} is removed.")
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_credit(request, number):
    order = get_object_or_404(request.store.orders, number=number)
    form = CreditForm(request.POST, order=order)
    if not form.is_valid():
        return _show_order(request, number, credit_form=form)
    if services.give_credit(request.store, number, form.cleaned_data["pay_by"]):
        messages.success(request, "Saved. The customer sees this on their order page.")
    return redirect("order_detail", number)


@require_POST
@vendor_page
def order_return(request, number):
    order = get_object_or_404(request.store.orders, number=number)
    form = ReturnForm(request.POST)
    if not form.is_valid():
        messages.warning(request, "Say how many came back, why, and whether you can sell it again.")
        return redirect("order_detail", number)
    details = form.cleaned_data
    line = get_object_or_404(order.lines, pk=details.pop("line"))  # Only from this order.
    if services.return_items(request.store, number, line.pk, **details):
        stock = "It's back in stock." if line.item_size_id else "Your sales are corrected."
        if not details["can_resell"]:
            stock = "What it cost you is taken off your profit."
        messages.success(request, f"Return saved. {stock}")
    else:
        messages.warning(request, "Nothing was saved, because this order had changed. Here is how it looks now.")
    return redirect("order_detail", number)
