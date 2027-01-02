"""Ordering pages for customers. Signing in is optional. See the shoppers app."""

from django.contrib import messages
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from accounts.limits import visitor_ip
from catalog.kinds import size_words
from catalog.models import clean_app, find_public_item, find_size
from catalog.sources import is_vendor
from catalog.templatetags.money import cedis
from offers.models import PriceRequest
from shoppers.signin import details as known_details
from shoppers.signin import keep_details
from stores.models import Store

from . import basket
from .forms import BasketCheckoutForm, CheckoutForm, ReviewForm, SentForm
from .models import Order, Review
from .services import CannotOrder, place_basket, place_order, say_paid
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
    known = {"name": offer.name, "phone": offer.phone} if offer else known_details(request)
    most = None if offer else size.stock
    form = CheckoutForm(request.POST or None, store=item.store, price=price, most=most, initial=known)
    if request.method == "POST" and form.is_valid():
        details = {"zone": None, "quantity": 1, "ip": visitor_ip(request), **form.cleaned_data}
        try:
            order = place_order(item=item, size_id=size.pk, app=app, offer=offer, **details)
            _keep(request, details)
            return redirect(order)
        except CannotOrder as problem:
            form.add_error(None, str(problem))
            size = item.sizes.filter(pk=size.pk).first()
            if size is None:
                return redirect(item.store)
            item.refresh_from_db()
            # Show today's price, so ordering again works.
            price = offer.price if offer else item.price
            form.data = {**form.data.dict(), "price_shown": price}
    context = {
        "store": item.store, "item": item, "size": size, "price": price, "offer": offer, "form": form,
        "fees": _fees(item.store),
    }  # fmt: skip
    return render(request, "orders/checkout.html", context)


def _keep(request, details):
    keep_details(request, **{field: details[field] for field in ["name", "phone", "address"]})


def _fees(store):
    return {str(zone.pk): str(zone.fee) for zone in store.zones.all()}


@require_POST
def item_choose(request, store_slug, item_slug):
    """The three buttons on an item's page: order now, add to basket, or ask for a better price."""
    item = find_public_item(store_slug, item_slug)
    size = find_size(item, request.POST.get("size"))
    if size is None or not size.stock:
        return redirect(item)
    app = clean_app(request.POST.get("from"))
    if request.POST.get("do") == "basket":
        if not basket.add(request, item.store, size, app):
            messages.warning(request, "Your basket is full. Order these first.")
        return redirect("basket", store_slug)
    page = "offer_ask" if request.POST.get("do") == "ask" else "checkout"
    return redirect(f"{reverse(page, args=[store_slug, item_slug])}?size={size.pk}&from={app}")


@never_cache
def basket_page(request, store_slug):
    store = get_object_or_404(Store.public, slug=store_slug)
    if request.method == "POST":
        quantity = request.POST.get("quantity", "")
        if quantity.isascii() and quantity.isdigit() and len(quantity) < 5:
            basket.change(request, store, request.POST.get("size", ""), int(quantity))
        return redirect("basket", store_slug)
    rows = basket.read(request, store)
    total = sum(row["total"] for row in rows)
    return render(request, "orders/basket.html", {"store": store, "rows": rows, "total": total})


@never_cache
def basket_checkout(request, store_slug):
    store = get_object_or_404(Store.public, slug=store_slug)
    rows = [row for row in basket.read(request, store) if row["quantity"]]
    total = sum(row["total"] for row in rows)
    seen = ",".join(f"{row['size'].pk}x{row['quantity']}@{row['item'].price}" for row in rows)
    form = BasketCheckoutForm(request.POST or None, store=store, price=total, seen=seen, initial=known_details(request))
    if request.method == "POST" and form.is_valid():
        details = {"zone": None, "ip": visitor_ip(request), **form.cleaned_data}
        earlier = store.orders.filter(form_key=details["form_key"]).first()
        if earlier:
            return redirect(earlier)  # Tapped twice. The first tap has already emptied the basket.
        del details["price_shown"]
        problem = "Your basket has just changed. Please check it and order again."
        if details.pop("seen") == seen and rows:
            wanted = [(row["size"].pk, row["quantity"], row["item"].price) for row in rows]
            try:
                order = place_basket(store, wanted, app=basket.came_from(request, store), **details)
            except CannotOrder as error:
                problem = str(error)
            else:
                basket.empty(request, store)
                _keep(request, details)
                return redirect(order)
        form.add_error(None, problem)
        form.data = {**form.data.dict(), "price_shown": total, "seen": seen}
    if not rows:
        return redirect("basket", store_slug)
    context = {"store": store, "rows": rows, "price": total, "form": form, "fees": _fees(store)}
    return render(request, "orders/checkout.html", context)


@never_cache
def order_track(request, token):
    return _track(request, _find(token))


@require_POST
def order_say_paid(request, token):
    """The customer has sent the money by Mobile Money, and tells the seller."""
    order = _find(token)
    form = SentForm({"paid_from": request.POST.get("paid_from", "").replace("\0", "")[:60], "amount": request.POST.get("amount")})
    if form.is_valid():
        say_paid(order, " ".join(form.cleaned_data["paid_from"].split()), form.cleaned_data["amount"])
    else:
        messages.warning(request, "Enter how much you sent, like 100.")
    return redirect(order)


@require_POST
def order_review(request, token):
    order = _find(token)
    if not order.can_review or is_vendor(request, order.store):
        return redirect(order)
    form = ReviewForm(request.POST)
    if not form.is_valid():
        return _track(request, order, form)
    lines = order.lines.all()
    # With several items we can't tell which one they mean, so it counts for the shop only.
    item = lines[0].item if len(lines) == 1 else None
    Review.objects.update_or_create(order=order, defaults={"store": order.store, "item": item, **form.cleaned_data})
    return redirect(order.get_absolute_url() + "#review")


def _find(token):
    orders = Order.objects.select_related("store", "review").prefetch_related("lines__item", "payments")
    return get_object_or_404(orders, token=token)


def _track(request, order, form=None):
    remember(request, order)
    link = request.build_absolute_uri(order.get_absolute_url())
    lines = ", ".join(
        f"{line.quantity} x {line.name}" + (f" ({line.size})" if size_words(line.size) else "") for line in order.lines.all()
    )
    message = f"Hello {order.store.name}, I just ordered {lines}. Order {order.number}, {cedis(order.total)}.\n{link}"
    if order.claim == Order.Claim.SENT and not order.is_paid:
        message = (
            f"Hello {order.store.name}, I have sent {cedis(order.claimed)} to your Mobile Money "
            f"for order {order.number}, {lines}.\n{link}"
        )
    steps = [Order.Status.NEW, *Order.NEXT.values()]
    context = {
        "store": order.store,
        "order": order,
        "steps": [{"label": step.label, "done": steps.index(step) <= steps.index(order.status)} for step in steps]
        if order.status in steps
        else [],
        "contacts": order.store.contacts(message),
        "message": message,
        "review": getattr(order, "review", None),
        "review_form": form or ReviewForm(),
        "is_own_shop": is_vendor(request, order.store),
    }
    return render(request, "orders/track.html", context)


@never_cache
def my_orders(request, store_slug):
    """Everything this customer ordered or asked for at one shop."""
    store = get_object_or_404(Store, slug=store_slug)
    return render(request, "storefront/yours.html", {"store": store, "parts": sort_out(find_yours(request, store))})


@never_cache
def all_orders(request):
    """Everything this customer ordered or asked for, at every shop."""
    counts = basket.shops(request)
    baskets = [{"shop": shop, "count": counts[shop.pk]} for shop in Store.public.filter(pk__in=counts)]
    return render(request, "storefront/all_yours.html", {"parts": sort_out(find_yours(request)), "baskets": baskets})
