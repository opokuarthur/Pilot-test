from django.contrib import admin

from orders.admin import ReadOnly

from .models import PriceRequest


@admin.register(PriceRequest)
class PriceRequestAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["item", "store", "name", "asked", "answer", "status", "created_at"]
    list_filter = ["status"]
    list_select_related = ["store", "item"]
    search_fields = ["name", "phone", "item__name", "store__name"]
    exclude = ["token", "form_key"]  # The token opens the customer's private page.
