from django.contrib import admin
from django.utils import timezone

from . import alerts
from .models import DeliveryZone, Report, Store


class DeliveryZoneInline(admin.TabularInline):
    model = DeliveryZone
    extra = 0


@admin.register(Store)
class StoreAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "owner", "whatsapp", "created_at", "closed_at"]
    list_filter = [("closed_at", admin.EmptyFieldListFilter), "is_listed"]
    search_fields = ["name", "slug", "owner__email", "whatsapp"]
    # Customers' money goes to the Mobile Money number, so nobody but the vendor changes it, not even us.
    readonly_fields = ["slug", "owner", "momo_network", "momo_number", "momo_name", "created_at", "closed_at"]
    inlines = [DeliveryZoneInline]
    actions = ["close_shops", "open_shops"]

    def has_add_permission(self, request):
        return False

    @admin.action(description="Close these shops to customers", permissions=["change"])
    def close_shops(self, request, stores):
        for store in stores.filter(closed_at=None):
            store.closed_at = timezone.now()
            store.save(update_fields=["closed_at"])
            self.log_change(request, store, "Closed to customers.")
            alerts.shop_closed(store)

    @admin.action(description="Open these shops again", permissions=["change"])
    def open_shops(self, request, stores):
        for store in stores.exclude(closed_at=None):
            store.closed_at = None
            store.save(update_fields=["closed_at"])
            self.log_change(request, store, "Opened again.")


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ["reason", "shop_name", "created_at", "done_at"]
    list_filter = [("done_at", admin.EmptyFieldListFilter), "reason"]
    search_fields = ["shop_name", "details", "contact"]
    list_select_related = ["store"]
    readonly_fields = ["store", "shop_name", "reason", "details", "contact", "created_at"]

    def has_add_permission(self, request):
        return False
