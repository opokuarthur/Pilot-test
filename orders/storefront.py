"""Ordering pages for customers. No login."""

from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache

from catalog.models import Item, clean_app
from catalog.templatetags.money import cedis
from stores.phones import whatsapp_link

from .forms import CheckoutForm
from .models import Order
from .services import CannotOrder, place_order


@never_cache
def checkout(request, store_slug, item_slug):
    item = get_object_or_404(
        Item.objects.select_related("store"), store__slug=store_slug, slug=item_slug, is_published=True
    )
    size_id = request.GET.get("size", "")
    size = item.sizes.filter(pk=size_id).first() if size_id.isascii() and size_id.isdigit() and len(size_id) < 19 else None
    if size is None:
        return redirect(item)

    form = CheckoutForm(request.POST or None, item=item, size=size)
    if request.method == "POST" and form.is_valid():
        details = {"zone": None, **form.cleaned_data}
        try:
            order = place_order(item=item, size_id=size.pk, app=clean_app(request.GET.get("from")), **details)
            return redirect(order)
        except CannotOrder as problem:
            form.add_error(None, str(problem))
            size.refresh_from_db()
            # Show today's price, so ordering again works.
            form.data = {**form.data.dict(), "price_shown": item.price}
    fees = {str(zone.pk): str(zone.fee) for zone in item.store.zones.all()}
    context = {"store": item.store, "item": item, "size": size, "form": form, "fees": fees}
    return render(request, "orders/checkout.html", context)


@never_cache
def order_track(request, token):
    order = get_object_or_404(Order.objects.select_related("store").prefetch_related("lines__item"), token=token)
    link = request.build_absolute_uri(order.get_absolute_url())
    lines = ", ".join(f"{line.quantity} x {line.name} ({line.size})" for line in order.lines.all())
    message = f"Hello {order.store.name}, I just ordered {lines}. Order {order.number}, {cedis(order.total)}.\n{link}"
    steps = [Order.Status.NEW, *Order.NEXT.values()]
    context = {
        "store": order.store,
        "order": order,
        "steps": [{"label": step.label, "done": steps.index(step) <= steps.index(order.status)} for step in steps]
        if order.status in steps
        else [],
        "whatsapp_url": whatsapp_link(order.store.whatsapp, message),
    }
    return render(request, "orders/track.html", context)
