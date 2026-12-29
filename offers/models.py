import uuid
from datetime import timedelta

from django.db import models
from django.urls import reverse
from django.utils import timezone

from catalog.models import Item, ItemSize, LinkTap
from stores.models import Store
from stores.tokens import make_token

# How long a customer has to use a price the vendor gave them.
PRICE_LASTS = timedelta(hours=24)


class PriceRequest(models.Model):
    """One customer asking for a better price on one item, in one size."""

    class Status(models.TextChoices):
        WAITING = "waiting", "Waiting"
        COUNTERED = "countered", "You suggested a price"
        ACCEPTED = "accepted", "Price agreed"
        DECLINED = "declined", "Declined"
        ORDERED = "ordered", "Ordered"

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="offers")
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="offers")
    item_size = models.ForeignKey(ItemSize, on_delete=models.CASCADE, related_name="offers")
    token = models.CharField(max_length=40, unique=True, default=make_token, editable=False)
    form_key = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)
    app = models.CharField("came from", max_length=10, choices=LinkTap.App, default=LinkTap.App.OTHER)

    name = models.CharField(max_length=80)
    phone = models.CharField(max_length=20)
    note = models.CharField(max_length=200, blank=True)

    status = models.CharField(max_length=10, choices=Status, default=Status.WAITING)
    asked = models.DecimalField("price they asked for", max_digits=8, decimal_places=2)
    # The vendor's own suggestion, or the price they accepted.
    answer = models.DecimalField("vendor's price", max_digits=8, decimal_places=2, null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    order = models.OneToOneField("orders.Order", on_delete=models.SET_NULL, null=True, blank=True, related_name="offer")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]

    def get_absolute_url(self):
        return reverse("offer_page", args=[self.token])

    @property
    def has_expired(self):
        open_price = self.status in (self.Status.COUNTERED, self.Status.ACCEPTED)
        return open_price and self.expires_at <= timezone.now()

    @property
    def can_order(self):
        return self.status == self.Status.ACCEPTED and not self.has_expired

    @property
    def price(self):
        """What the customer pays. If the item is now on sale for less, they get the lower price."""
        return min(self.answer, self.item.price)

    @property
    def gain(self):
        """What the vendor makes at the price asked for. Only for the vendor's eyes."""
        return self.asked - self.item.cost

    @property
    def loss(self):
        return -self.gain

    def give_price(self, status, amount):
        self.status, self.answer, self.expires_at = status, amount, timezone.now() + PRICE_LASTS

    def __str__(self):
        return f"{self.name}, {self.item}"
