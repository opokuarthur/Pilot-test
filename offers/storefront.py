"""Bargaining pages for customers. No login: the private link is the key."""

from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from accounts.limits import visitor_ip
from catalog.models import clean_app, find_public_item, find_size
from catalog.templatetags.money import cedis
from orders.yours import remember
from shoppers.signin import details as known_details
from stores.phones import whatsapp_link

from . import services
from .forms import AskForm
from .models import PriceRequest


@never_cache
def ask(request, store_slug, item_slug):
    item = find_public_item(store_slug, item_slug)
    size = find_size(item, request.GET.get("size"))
    if size is None or not size.stock or not item.can_bargain:
        return redirect(item)
    form = AskForm(request.POST or None, item=item, initial=known_details(request))
    if request.method == "POST" and form.is_valid():
        try:
            app = clean_app(request.GET.get("from"))
            return redirect(services.ask(item=item, size=size, app=app, ip=visitor_ip(request), **form.cleaned_data))
        except services.CannotAnswer as problem:
            form.add_error(None, str(problem))
    return render(request, "offers/ask.html", {"store": item.store, "item": item, "size": size, "form": form})


@never_cache
def offer_page(request, token):
    offer = get_object_or_404(PriceRequest.objects.select_related("store", "item", "item_size", "order"), token=token)
    remember(request, offer)
    item, link = offer.item, request.build_absolute_uri(offer.get_absolute_url())
    message = (
        f"Hello {offer.store.name}, I sent a price request for the {item.name}. "
        f"It's {cedis(item.price)} and I'm asking for {cedis(offer.asked)}. - {offer.name}"
    )
    context = {
        "store": offer.store,
        "offer": offer,
        "item": item,
        "size": offer.item_size,
        "available": item.is_published and offer.item_size.stock > 0,
        "link": link,
        "whatsapp_url": whatsapp_link(offer.store.whatsapp, message),
    }
    return render(request, "offers/offer.html", context)


@require_POST
def offer_take(request, token):
    get_object_or_404(PriceRequest, token=token)
    offer = services.take_counter(token)
    return redirect("offer_checkout" if offer.can_order else "offer_page", token)
