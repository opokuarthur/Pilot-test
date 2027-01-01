from datetime import timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from accounts.forms import DeleteAccountForm
from catalog.models import LinkTap
from catalog.sharing import bio_links
from config.sites import customer_link
from orders import reports
from orders.periods import period
from orders.reviews import rating

from . import alerts
from .access import vendor_page
from .forms import DeliveryZoneForm, LookForm, StoreCreateForm, StoreForm
from .models import DeliveryZone, Store, make_slug
from .services import delete_store
from .themes import THEMES


@login_required
def store_create(request):
    if Store.objects.filter(owner=request.user).exists():
        return redirect("dashboard")
    # The owner comes from the login, never from the form.
    # They may have picked a theme before signing up.
    theme = request.session.get("theme", "")
    form = StoreCreateForm(request.POST or None, request.FILES or None, instance=Store(owner=request.user, theme=theme))
    if request.method == "POST" and form.is_valid():
        try:
            with transaction.atomic():
                form.save()
        except IntegrityError:
            if not Store.objects.filter(owner=request.user).exists():
                # Someone took the same shop address at this very moment, so we pick the next one.
                form.instance.slug = ""
                form.save()
            # Otherwise it was a double tap, and the first one made the shop.
        request.session.pop("theme", None)
        messages.success(request, "Your shop is open. Now add something to sell.")
        return redirect("dashboard")
    return render(request, "stores/store_create.html", {"form": form})


@login_required
@require_POST
def store_check(request):
    """Lets the setup steps check what's typed so far, with the same rules as saving. It saves nothing."""
    form = StoreCreateForm(request.POST, instance=Store(owner=request.user))
    name = request.POST.get("name", "")[:60].strip()
    address = customer_link(request, reverse("shop_page", args=[make_slug(name)])) if name else ""
    return JsonResponse({"errors": form.errors, "address": address.partition("://")[2].strip("/")})


@vendor_page
def dashboard(request):
    store = request.store
    steps = [
        {"title": "Add something to sell", "text": "A photo, a price and sizes are enough to start.",
         "button": "Post an item", "url": "item_add", "done": store.items.exists(), "photo": "labone/plum"},
        {"title": "Choose your shop's look", "text": "Start with a ready-made theme. You can change it any time.",
         "button": "Choose a theme", "url": "theme_edit", "done": bool(store.theme), "photo": "adum/desktop"},
        {"title": "Get paid by Mobile Money", "text": "Without it, customers can only pay cash on delivery.",
         "button": "Add your number", "url": "store_edit", "done": bool(store.momo_number), "icon": "pay"},
        {"title": "Say where you deliver", "text": "Set a fee for each area, so it is added to the order.",
         "button": "Add an area", "url": "zone_add", "done": store.zones.exists(), "icon": "delivery"},
        {"title": "Add your social accounts", "text": "Instagram, TikTok, Snapchat and the others you use.",
         "button": "Add accounts", "url": "store_edit", "done": bool(store.socials), "icon": "chat"},
    ]  # fmt: skip
    week = timezone.localdate() - timedelta(days=6)
    taps = LinkTap.objects.filter(item__store=request.store, day__gte=week)
    month = period("month")
    latest = request.store.orders.prefetch_related("lines__item")[:4]
    context = {
        "steps": steps,
        "all_done": all(step["done"] for step in steps),
        "latest": latest,
        "rating": rating(request.store.reviews, show=3),
        "month": reports.totals(store, month),
        "owed": reports.owed(request.store),
        "chart": reports.chart(store, month),
        "best": reports.by_item(store, month)[:4],
        "items": request.store.items.filter(is_published=True)[:4],
        "item_count": request.store.items.count(),
        "bios": bio_links(store, customer_link(request, store.get_absolute_url())),
        "tap_count": taps.aggregate(total=Sum("count"))["total"] or 0,
    }
    return render(request, "stores/dashboard.html", context)


@vendor_page
def store_edit(request):
    paid_to = request.store.momo  # Before the form writes on the store.
    form = StoreForm(request.POST or None, request.FILES or None, instance=request.store)
    if request.method == "POST" and form.is_valid():
        store = form.save()
        if store.momo != paid_to:
            alerts.payment_changed(store)
        messages.success(request, "Your store details are saved.")
        return redirect("store_edit")
    if form.is_bound:
        # The form has already written the rejected values onto the store in memory.
        request.store.refresh_from_db()
    return render(request, "stores/store_edit.html", {"form": form})


def _plain(name):
    """Phones type a curly ’ where the shop's name may have a straight one, so both count as the same."""
    return " ".join(name.replace("’", "'").replace("‘", "'").split()).casefold()


@vendor_page
def store_delete(request):
    """Asks for the shop's name first, because this erases everything."""
    store = request.store
    wrong = False
    form = DeleteAccountForm(request.user, request.POST or None)
    if request.method == "POST":
        wrong = _plain(request.POST.get("typed", "")) != _plain(store.name)
        if form.is_valid() and not wrong:
            delete_store(store)
            messages.success(request, f"{store.name} is deleted. You can open a new shop here.")
            return redirect("store_create")
    context = {
        "wrong": wrong,
        "form": form,
        "items": store.items.count(),
        "orders": store.orders.count(),
        "unfinished": store.orders.filter(status__in=["new", "confirmed", "on_the_way"]).count(),
    }
    return render(request, "stores/store_delete.html", context)


def theme_use(request, theme):
    """
    "Use this theme" on the public theme pages. Someone new signs up first, and their
    choice waits in their session. Someone with a shop still has to confirm it.
    """
    if theme not in THEMES:
        raise Http404
    if request.user.is_authenticated and Store.objects.filter(owner=request.user).exists():
        return redirect(f"{reverse('theme_edit')}#{theme}")
    request.session["theme"] = theme
    return redirect("store_create" if request.user.is_authenticated else "signup")


@vendor_page
def theme_edit(request):
    if request.method == "POST":
        theme = request.POST.get("theme")
        if theme not in THEMES:
            raise Http404
        request.store.theme = theme
        request.store.save(update_fields=["theme"])
        messages.success(request, f"Your shop now uses {THEMES[theme]['name']}.")
        return redirect("theme_edit")
    return render(request, "stores/theme_edit.html", {"themes": THEMES, "current": THEMES[request.store.look]})


# Colours that suit most shops. The colour box beside them allows any other.
COLOURS = ["#153d30", "#1b1b1b", "#1f3a5f", "#5b2a6b", "#8a1c3c", "#c2410c", "#c98a9b"]


@vendor_page
def look_edit(request):
    form = LookForm(request.POST or None, request.FILES or None, instance=request.store)
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, "Saved. Customers see your new look now.")
        return redirect("look_edit")
    if form.is_bound:
        # The form has already written the rejected values onto the store in memory.
        request.store.refresh_from_db()
    context = {"form": form, "themes": THEMES, "look": form["theme"].value() or request.store.look, "colours": COLOURS}
    return render(request, "stores/look_edit.html", context)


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
