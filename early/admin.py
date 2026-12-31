from django.contrib import admin

from .models import EarlySeller


@admin.register(EarlySeller)
class EarlySellerAdmin(admin.ModelAdmin):
    """For correcting or deleting an entry, such as when someone asks to be removed."""

    list_display = ["shop_name", "name", "whatsapp", "town", "created_at"]
    search_fields = ["shop_name", "name", "whatsapp"]
