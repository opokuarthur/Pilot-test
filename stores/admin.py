from django.contrib import admin

from .models import DeliveryZone, Store


class DeliveryZoneInline(admin.TabularInline):
    model = DeliveryZone
    extra = 0


@admin.register(Store)
class StoreAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "owner", "whatsapp", "created_at"]
    search_fields = ["name", "slug", "owner__email", "whatsapp"]
    readonly_fields = ["slug", "created_at"]
    inlines = [DeliveryZoneInline]
