from django.contrib import admin

from .models import Item, ItemSize


class ItemSizeInline(admin.TabularInline):
    model = ItemSize
    extra = 0


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ["name", "store", "category", "price", "is_published", "taken_down", "created_at"]
    list_filter = ["is_published", "taken_down", "category"]
    list_select_related = ["store"]
    search_fields = ["name", "store__name"]
    readonly_fields = ["slug", "created_at"]
    inlines = [ItemSizeInline]
