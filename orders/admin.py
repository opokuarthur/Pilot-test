from django.contrib import admin

from .models import Customer, Order, OrderItem, OrderPayment, Review
from .services import forget_customer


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


class OrderPaymentInline(ReadOnly, admin.TabularInline):
    model = OrderPayment


@admin.register(Order)
class OrderAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["number", "store", "name", "status", "is_paid", "by_hand", "total", "created_at"]
    list_filter = ["status", "is_paid", "by_hand"]
    list_select_related = ["store"]
    search_fields = ["number", "name", "customer__phone", "store__name"]
    exclude = ["token", "form_key"]  # With the token, anyone could open the customer's page.
    inlines = [OrderItemInline, OrderPaymentInline]


@admin.register(Customer)
class CustomerAdmin(ReadOnly, admin.ModelAdmin):
    list_display = ["name", "phone", "store"]
    list_select_related = ["store"]
    search_fields = ["name", "phone"]
    actions = ["forget"]

    @admin.action(description="Erase who these customers were (can't be undone)", permissions=["erase"])
    def forget(self, request, customers):
        for customer in customers:
            self.log_change(request, customer, "Erased on request.")
            forget_customer(customer)

    def has_erase_permission(self, request):
        return request.user.is_superuser


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    """We can hide a review, but never write or change one."""

    list_display = ["store", "stars", "words", "is_hidden", "created_at"]
    list_filter = ["is_hidden", "stars"]
    list_select_related = ["store"]
    fields = ["store", "item", "stars", "words", "is_hidden"]
    readonly_fields = ["store", "item", "stars", "words"]

    def has_add_permission(self, request):
        return False
