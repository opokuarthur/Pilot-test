"""Where a vendor answers price requests."""

from django.contrib import messages
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from catalog.templatetags.money import cedis
from config.sites import customer_link
from stores.access import vendor_page
from stores.phones import whatsapp_link

from . import services
from .forms import CounterForm
from .models import PriceRequest

Status = PriceRequest.Status


@vendor_page
def offers(request):
    all_offers = request.store.offers.select_related("item", "item_size", "order")
    page = Paginator(all_offers.exclude(status=Status.WAITING), 20).get_page(request.GET.get("page"))
    for offer in page:
        offer.whatsapp_url = _answer_message(request, offer)
    # Oldest first, so nobody waits longest at the bottom.
    waiting = all_offers.filter(status=Status.WAITING).order_by("created_at")
    return render(request, "offers/offers.html", {"waiting": waiting, "page": page})


@require_POST
@vendor_page
def offer_answer(request, pk):
    get_object_or_404(request.store.offers, pk=pk)
    form = CounterForm(request.POST)
    amount = form.cleaned_data["amount"] if form.is_valid() else None
    try:
        offer = services.answer(request.store, pk, request.POST.get("action"), amount)
    except services.CannotAnswer as problem:
        messages.warning(request, str(problem))
    else:
        messages.success(request, f"{offer.name} can now see your answer. Send it on WhatsApp too, so they know.")
    return redirect("offers")


def _answer_message(request, offer):
    link = customer_link(request, offer.get_absolute_url())
    words = {
        Status.ACCEPTED: f"yes, you can have the {offer.item.name} for {cedis(offer.answer or 0)}. Order here within 24 hours:",
        Status.COUNTERED: f"I can do {cedis(offer.answer or 0)} for the {offer.item.name}. Answer here within 24 hours:",
        Status.DECLINED: f"sorry, I can't do {cedis(offer.asked)} for the {offer.item.name}. See it here:",
    }.get(offer.status)
    return whatsapp_link(offer.phone, f"Hello {offer.name}, {words}\n{link}") if words else ""
