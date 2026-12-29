from datetime import timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Sum
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from catalog.models import LinkTap
from orders import reports

from .access import vendor_page
from .forms import DeliveryZoneForm, StoreCreateForm, StoreForm
from .models import DeliveryZone, Store


@login_required
def store_create(request):
    if Store.objects.filter(owner=request.user).exists():
        return redirect("dashboard")
    # The owner comes from the login, never from the form.
    form = StoreCreateForm(request.POST or None, instance=Store(owner=request.user))
    if request.method == "POST" and form.is_valid():
        form.save()
        return redirect("dashboard")
    return render(request, "stores/store_create.html", {"form": form})


@vendor_page
def dashboard(request):
    steps = [
        {"label": "Post your first item", "done": request.store.items.exists(), "url": "item_add"},
        {"label": "Add where you deliver", "done": request.store.zones.exists(), "url": "zone_add"},
        {"label": "Add your Instagram, TikTok and other accounts", "done": bool(request.store.socials), "url": "store_edit"},
        {"label": "Add your Mobile Money details", "done": bool(request.store.momo_number), "url": "store_edit"},
    ]
    week = timezone.localdate() - timedelta(days=6)
    taps = LinkTap.objects.filter(item__store=request.store, day__gte=week)
    latest = request.store.orders.prefetch_related("lines__item")[:4]
    context = {
        "steps": steps,
        "all_done": all(step["done"] for step in steps),
        "latest": latest,
        "month": reports.totals(request.store, "month"),
        "owed": reports.owed(request.store),
        "chart": reports.by_day(request.store, "month"),
        "best": reports.by_item(request.store, "month")[:4],
        "items": request.store.items.filter(is_published=True)[:4],
        "item_count": request.store.items.count(),
        "tap_count": taps.aggregate(total=Sum("count"))["total"] or 0,
    }
    return render(request, "stores/dashboard.html", context)


@vendor_page
def store_edit(request):
    form = StoreForm(request.POST or None, request.FILES or None, instance=request.store)
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, "Your store details are saved.")
        return redirect("store_edit")
    if form.is_bound:
        # The form has already written the rejected values onto the store in memory.
        request.store.refresh_from_db()
    return render(request, "stores/store_edit.html", {"form": form})


@vendor_page
def zone_add(request):
    return _zone_form(request, DeliveryZone(store=request.store))


@vendor_page
def zone_edit(request, pk):
    # Looks only inside this vendor's store. Another vendor's zone gives a 404.
    return _zone_form(request, get_object_or_404(request.store.zones, pk=pk))


def _zone_form(request, zone):
    form = DeliveryZoneForm(request.POST or None, instance=zone)
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, f"{zone.name} is saved.")
        return redirect("store_edit")
    return render(request, "stores/zone_form.html", {"form": form, "zone": zone})


@require_POST
@vendor_page
def zone_delete(request, pk):
    zone = get_object_or_404(request.store.zones, pk=pk)
    zone.delete()
    messages.success(request, f"{zone.name} is removed.")
    return redirect("store_edit")
