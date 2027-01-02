"""Pages where a vendor manages their items."""

from django.contrib import messages
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse

from config.sites import customer_link
from stores.access import vendor_page

from .forms import ItemForm, RestockForm
from .kinds import KINDS
from .models import Item
from .services import add_stock, delete_item, is_part_of_history
from .sharing import bio_links, share_guides
from .templatetags.money import cedis


@vendor_page
def items(request):
    # prefetch_related loads all sizes and taps in two queries, not two for every item.
    all_items = request.store.items.prefetch_related("sizes", "taps")
    page = Paginator(all_items, 30).get_page(request.GET.get("page"))
    return render(request, "catalog/items.html", {"page": page})


@vendor_page
def item_add(request):
    return _item_form(request, Item(store=request.store))


@vendor_page
def item_edit(request, pk):
    return _item_form(request, get_object_or_404(request.store.items, pk=pk))


def _item_form(request, item):
    is_new = item.pk is None
    form = ItemForm(request.POST or None, request.FILES or None, instance=item)
    if request.method == "POST" and form.is_valid():
        item = form.save()
        if is_new:
            return redirect("item_share", item.pk)
        messages.success(request, f"{item.name} is saved.")
        return redirect("items")
    # On an error the form holds a rejected photo, so show the saved one.
    saved = None if is_new else request.store.items.get(pk=item.pk)
    return render(request, "catalog/item_form.html", {"form": form, "saved": saved, "kinds": KINDS})


@vendor_page
def item_restock(request, pk):
    """New stock has arrived: add it to what is left."""
    item = get_object_or_404(request.store.items, pk=pk)
    form = RestockForm(item, request.POST or None)
    if request.method == "POST" and form.is_valid():
        old_cost, added = item.cost, form.cleaned_data["added"]
        item = add_stock(request.store, pk, added, form.cleaned_data["cost"], form.cleaned_data["key"])
        if item is None:
            messages.success(request, "That stock was already added, so we didn't add it twice.")
            return redirect("items")
        words = f"{sum(added.values())} added to {item.name}. You now have {item.stock}."
        if item.cost != old_cost:
            words += f" Each one now counts as costing you {cedis(item.cost)}."
        messages.success(request, words)
        return redirect("items")
    return render(request, "catalog/item_restock.html", {"form": form, "item": item})


@vendor_page
def item_delete(request, pk):
    """Asks first, because this can't be undone."""
    item = get_object_or_404(request.store.items, pk=pk)
    if request.method == "POST":
        delete_item(request.store, pk)
        messages.success(request, f"{item.name} is deleted.")
        return redirect("items")
    context = {
        "item": item,
        "history": is_part_of_history(item),
        "asking": item.offers.filter(status__in=["waiting", "countered", "accepted"]).count(),
    }
    return render(request, "catalog/item_delete.html", context)


@vendor_page
def item_share(request, pk):
    item = get_object_or_404(request.store.items, pk=pk)
    link = customer_link(request, item.get_absolute_url())
    shop_link = customer_link(request, reverse("shop_page", args=[request.store.slug]))
    context = {"item": item, "guides": share_guides(item, link), "bios": bio_links(request.store, shop_link)}
    return render(request, "catalog/item_share.html", context)
