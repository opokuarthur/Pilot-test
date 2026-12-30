"""The steps of a bargain. Each one locks the request, so two taps can't clash."""

from django.db import transaction

from accounts.limits import allow_customer
from stores import alerts

from .models import PriceRequest

Status = PriceRequest.Status
MAX_WAITING = 5


class CannotAnswer(Exception):
    """Holds a message we can show to the person."""


@transaction.atomic
def ask(*, item, size, form_key, ip="", **details):
    # Locking the size makes a double tap wait, and then find the first request.
    if item.sizes.select_for_update().filter(pk=size.pk, item__is_published=True).first() is None:
        raise CannotAnswer("Sorry, this is no longer available.")
    earlier = PriceRequest.objects.filter(form_key=form_key, store=item.store).first()
    if earlier:
        return earlier
    waiting = item.store.offers.filter(phone=details["phone"], status=Status.WAITING)
    if waiting.count() >= MAX_WAITING:
        raise CannotAnswer("You have several requests waiting already. Please wait for the seller to answer.")
    if not allow_customer("offer", item.store, ip):
        raise CannotAnswer("Too many requests have come from your connection. Please message the seller instead.")
    offer = PriceRequest.objects.create(store=item.store, item=item, item_size=size, form_key=form_key, **details)
    alerts.new_request(offer)
    return offer


@transaction.atomic
def answer(store, pk, action, amount=None):
    """The vendor accepts, suggests another price, or declines."""
    offer = store.offers.select_for_update(of=("self",)).select_related("item").get(pk=pk)

    if action == "decline":
        # A vendor can also take back a price that hasn't been used yet.
        if offer.status not in (Status.WAITING, Status.COUNTERED, Status.ACCEPTED):
            raise CannotAnswer("This request is already closed.")
        offer.status = Status.DECLINED
    elif offer.status != Status.WAITING:
        raise CannotAnswer("You have already answered this request.")
    elif action == "accept":
        offer.give_price(Status.ACCEPTED, offer.asked)
    elif action == "counter":
        if amount is None or not offer.asked < amount < offer.item.price:
            raise CannotAnswer("Suggest a price between what they asked for and your selling price.")
        offer.give_price(Status.COUNTERED, amount)
    else:
        raise CannotAnswer("Choose accept, suggest or decline.")
    offer.save()
    return offer


@transaction.atomic
def take_counter(token):
    """The customer says yes to the vendor's suggestion."""
    offer = PriceRequest.objects.select_for_update().get(token=token)
    if offer.status == Status.COUNTERED and not offer.has_expired:
        offer.give_price(Status.ACCEPTED, offer.answer)
        offer.save()
    return offer
