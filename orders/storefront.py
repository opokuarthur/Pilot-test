"""Ordering pages for customers. No login."""

from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from catalog.models import clean_app, find_public_item, find_size
from catalog.sources import is_vendor
from catalog.templatetags.money import cedis
from offers.models import PriceRequest
from stores.models import Store
from stores.phones import whatsapp_link

from .forms import CheckoutForm, ReviewForm
from .models import Order, Review
from .services import CannotOrder, place_order
from .yours import find_yours, remember, sort_out


@never_cache
def checkout(request, store_slug, item_slug):
    item = find_public_item(store_slug, item_slug)
    size = find_size(item, request.GET.get("size"))
    if size is None:
        return redirect(item)
    return _checkout(request, item, size, app=clean_app(request.GET.get("from")))


@never_cache
def offer_checkout(request, token):
    """The same checkout, at the price agreed for this one customer."""
    offers = PriceRequest.objects.select_related("item__store", "item_size")
    offer = get_object_or_404(offers, token=token)
    if not offer.can_order or not offer.item.is_published:
        return redirect(offer)
    return _checkout(request, offer.item, offer.item_size, app=offer.app, offer=offer)


def _checkout(request, item, size, app, offer=None):
    price = offer.price if offer else item.price
    known = {"name": offer.name, "phone": offer.phone} if offer else None
    form = CheckoutForm(
        request.POST or None, item=item, size=size, price=price, one_only=bool(offer), initial=known
    )
    if request.method == "POST" and form.is_valid():
        details = {"zone": None, "quantity": 1, **form.cleaned_data}
        try:
            return redirect(place_order(item=item, size_id=size.pk, app=app, offer=offer, **details))
        except CannotOrder as problem:
            form.add_error(None, str(problem))
            size = item.sizes.filter(pk=size.pk).first()
            if size is None:
                return redirect(item.store)
            # Show today's price, so ordering again works.
            price = offer.price if offer else item.price
            form.data = {**form.data.dict(), "price_shown": price}
    fees = {str(zone.pk): str(zone.fee) for zone in item.store.zones.all()}
    context = {
        "store": item.store, "item": item, "size": size, "price": price, "offer": offer, "form": form, "fees": fees,
    }  # fmt: skip
    return render(request, "orders/checkout.html", context)


@never_cache
def order_track(request, token):
    return _track(request, _find(token))


@require_POST
def order_review(request, token):
    order = _find(token)
    if not order.can_review or is_vendor(request, order.store):
        return redirect(order)
    form = ReviewForm(request.POST)
    if not form.is_valid():
        return _track(request, order, form)
    line = order.lines.all()[0]
    Review.objects.update_or_create(order=order, defaults={"store": order.store, "item": line.item, **form.cleaned_data})
    return redirect(order.get_absolute_url() + "#review")


def _find(token):
    orders = Order.objects.select_related("store", "review").prefetch_related("lines__item")
    return get_object_or_404(orders, token=token)


def _track(request, order, form=None):
    remember(request, order)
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
        "review": getattr(order, "review", None),
        "review_form": form or ReviewForm(),
        "is_own_shop": is_vendor(request, order.store),
    }
    return render(request, "orders/track.html", context)


@never_cache
def my_orders(request, store_slug):
    """Everything this browser ordered or asked for at one shop."""
    store = get_object_or_404(Store, slug=store_slug)
    return render(request, "storefront/yours.html", {"store": store, "parts": sort_out(find_yours(request, store))})


@never_cache
def all_orders(request):
    """Everything this browser ordered or asked for, at every shop."""
    return render(request, "storefront/all_yours.html", {"parts": sort_out(find_yours(request))})
