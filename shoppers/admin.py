from django.contrib import admin

from .models import Shopper


@admin.register(Shopper)
class ShopperAdmin(admin.ModelAdmin):
    list_display = ["email", "created_at"]
    search_fields = ["email"]
    fields = ["email", "name", "phone", "address", "created_at"]
    readonly_fields = ["created_at"]
