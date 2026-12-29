"""Pages where a vendor handles their orders."""

from django.contrib import messages
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from config.sites import customer_link
from stores.access import vendor_page
from stores.phones import whatsapp_link

from . import reports, services
from .forms import ReturnForm
from .models import Order


@vendor_page
def orders(request):
    all_orders = request.store.orders.prefetch_related("lines__item")
    page = Paginator(all_orders, 30).get_page(request.GET.get("page"))
    return render(request, "orders/orders.html", {"page": page})


@vendor_page
def sales(request):
    period = request.GET.get("period")
    period = period if period in reports.PERIODS else "week"
    most = "sold" if request.GET.get("most") == "sold" else "profit"
    context = {
        "periods": reports.PERIODS,
        "period": period,
        "most": most,
        "totals": reports.totals(request.store, period),
        "owed": reports.owed(request.store),
        "chart": reports.by_day(request.store, period),
        "new_orders": request.store.new_order_count,
        "items": reports.by_item(request.store, period, most),
        "apps": reports.by_app(request.store, period),
    }
    return render(request, "orders/sales.html", context)


@vendor_page
def order_detail(request, number):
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
        "whatsapp_url": whatsapp_link(order.customer.phone, hello),
    }
    return render(request, "orders/order_detail.html", context)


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
    order = get_object_or_404(request.store.orders, number=number)
    order.is_paid = request.POST.get("paid") == "yes"
    order.save(update_fields=["is_paid"])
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
        stock = "It's back in stock." if details["can_resell"] else "What it cost you is taken off your profit."
        messages.success(request, f"Return saved. {stock}")
    else:
        messages.warning(request, "Nothing was saved, because this order had changed. Here is how it looks now.")
    return redirect("order_detail", number)
