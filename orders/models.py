import secrets
import uuid

from django.db import models
from django.urls import reverse

from catalog.models import Item, ItemSize, LinkTap
from stores.models import Store


def make_token():
    """A long random code. Nobody can guess another customer's order page."""
    return secrets.token_urlsafe(16)


class Customer(models.Model):
    """Someone who bought from one store. The same person at two stores is two records."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="customers")
    name = models.CharField(max_length=80)
    phone = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["store", "phone"], name="one_customer_per_phone_in_a_store")]

    def __str__(self):
        return self.name


class Order(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "New"
        CONFIRMED = "confirmed", "Confirmed"
        ON_THE_WAY = "on_the_way", "On the way"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class Payment(models.TextChoices):
        MOMO = "momo", "Mobile Money"
        CASH = "cash", "Cash on delivery"

    # An order moves forward one step at a time.
    NEXT = {
        Status.NEW: Status.CONFIRMED,
        Status.CONFIRMED: Status.ON_THE_WAY,
        Status.ON_THE_WAY: Status.COMPLETED,
    }

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="orders")
    customer = models.ForeignKey(Customer, on_delete=models.RESTRICT, related_name="orders")
    number = models.PositiveIntegerField()  # Counts from 1001 inside each store.
    token = models.CharField(max_length=40, unique=True, default=make_token, editable=False)
    # Made when the checkout page opens. Sending the same page twice gives one order.
    form_key = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)

    status = models.CharField(max_length=12, choices=Status, default=Status.NEW)
    payment = models.CharField(max_length=5, choices=Payment)
    is_paid = models.BooleanField(default=False)
    app = models.CharField("came from", max_length=10, choices=LinkTap.App, default=LinkTap.App.OTHER)

    name = models.CharField(max_length=80)
    zone_name = models.CharField("delivery area", max_length=60, blank=True)
    address = models.CharField("address or landmark", max_length=200)
    note = models.CharField(max_length=200, blank=True)
    fee = models.DecimalField(max_digits=8, decimal_places=2)
    total = models.DecimalField(max_digits=10, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        constraints = [models.UniqueConstraint(fields=["store", "number"], name="one_order_per_number_in_a_store")]

    def get_absolute_url(self):
        return reverse("order_track", args=[self.token])

    @property
    def next_status(self):
        following = self.NEXT.get(self.status)
        return self.Status(following) if following else None

    @property
    def can_cancel(self):
        return self.next_status is not None

    def __str__(self):
        return f"Order {self.number}"


class OrderItem(models.Model):
    """
    What was bought. Names and prices are COPIED here, so changing an item
    later never changes an old order.
    """

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="lines")
    item = models.ForeignKey(Item, on_delete=models.SET_NULL, null=True, related_name="order_lines")
    item_size = models.ForeignKey(ItemSize, on_delete=models.SET_NULL, null=True, related_name="+")
    name = models.CharField(max_length=80)
    size = models.CharField(max_length=20)
    listed_price = models.DecimalField(max_digits=8, decimal_places=2)
    price = models.DecimalField("price paid", max_digits=8, decimal_places=2)
    cost = models.DecimalField(max_digits=8, decimal_places=2)
    quantity = models.PositiveIntegerField()

    @property
    def subtotal(self):
        return self.price * self.quantity

    def __str__(self):
        return self.name
