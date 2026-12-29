from django.contrib import admin

from .models import Customer, Order, OrderItem


class ReadOnly:
    """Changing orders by hand here would leave stock wrong, so we only look."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class OrderItemInline(ReadOnly, admin.TabularInline):
    model = OrderItem


@admin.register(Order)
class OrderAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["number", "store", "name", "status", "is_paid", "by_hand", "total", "created_at"]
    list_filter = ["status", "is_paid", "by_hand"]
    list_select_related = ["store"]
    search_fields = ["number", "name", "customer__phone", "store__name"]
    exclude = ["token", "form_key"]  # With the token, anyone could open the customer's page.
    inlines = [OrderItemInline]


@admin.register(Customer)
class CustomerAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["name", "phone", "store"]
    list_select_related = ["store"]
    search_fields = ["name", "phone"]
