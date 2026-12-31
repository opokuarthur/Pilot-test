import csv

from django.contrib.auth.decorators import login_required
from django.db.models import Count
from django.http import Http404, HttpResponse
from django.shortcuts import redirect, render
from django.templatetags.static import static
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache

from accounts.limits import HOUR, allow, visitor_ip
from config.sites import vendor_link
from orders.download import phone_text, safe_cell
from stores.phones import whatsapp_link

from .forms import EarlyForm
from .models import EarlySeller


def join(request):
    form, too_many = EarlyForm(request.POST or None), False
    if request.method == "POST" and form.is_valid():
        ip = visitor_ip(request)
        if form.cleaned_data["website"]:
            return redirect("join_done")  # A program. It's told nothing, and nothing is saved.
        too_many = bool(ip) and not allow("join from", ip, most=60, within=HOUR)
        if not too_many:
            form.save_once()
            return redirect("join_done")
    page = {
        "form": form,
        "too_many": too_many,
        "link": request.build_absolute_uri(reverse("join")),
        "picture": request.build_absolute_uri(static("img/join/preview.jpg")),
    }
    return render(request, "early/join.html", page, status=429 if too_many else 200)


def join_done(request):
    message = f"I just joined the list for TapnBuy. It gives you your own online shop, and one link to share: {vendor_link(reverse('join'))}"
    return render(request, "early/done.html", {"share": whatsapp_link("", message)})


def owner_only(view):
    """The people on the list trusted us with their numbers. Another seller is told the page doesn't exist."""

    @never_cache
    @login_required
    def check(request):
        if not request.user.is_superuser:
            raise Http404
        return view(request)

    return check


@owner_only
def join_list(request):
    sellers = list(EarlySeller.objects.all())
    numbers = EarlySeller.objects.values("whatsapp").annotate(times=Count("pk"))
    twice = {each["whatsapp"] for each in numbers if each["times"] > 1}
    for seller in sellers:
        seller.twice = seller.whatsapp in twice
        seller.phone = phone_text(seller.whatsapp)
        seller.chat = whatsapp_link(seller.whatsapp, f"Hi {seller.name}, thank you for joining the TapnBuy list.")
    return render(request, "early/list.html", {"sellers": sellers, "people": len(numbers)})


@owner_only
def join_download(request):
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="tapnbuy-sellers-{timezone.localdate():%Y-%m-%d}.csv"'
    response.write("\ufeff")  # Tells Excel how to read letters such as ɛ and ɔ.
    writer = csv.writer(response)
    writer.writerow(["Joined", "Name", "Shop", "WhatsApp", "Sells", "Sells on", "Page", "Where", "Hardest part"])
    for each in EarlySeller.objects.all():
        row = [
            f"{timezone.localtime(each.created_at):%Y-%m-%d %H:%M}", each.name, each.shop_name, phone_text(each.whatsapp),
            each.sells_names, each.apps_names, each.page, each.town, each.hardest,
        ]  # fmt: skip
        writer.writerow([safe_cell(value) for value in row])
    return response
