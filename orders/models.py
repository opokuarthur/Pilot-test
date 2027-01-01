import uuid

from django.db import models
from django.db.models import F, Q
from django.urls import reverse
from django.utils import timezone

from catalog.models import Item, ItemSize, LinkTap
from stores.models import Store
from stores.tokens import make_token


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
        RETURNED = "returned", "Returned"  # Everything came back. Some of it back stays "completed".

    class Payment(models.TextChoices):
        MOMO = "momo", "Mobile Money"
        CASH = "cash", "Cash on delivery"

    class Claim(models.TextChoices):
        SENT = "sent", "Customer says they paid"
        MISSING = "missing", "Not received yet"

    # An order moves forward one step at a time.
    NEXT = {
        Status.NEW: Status.CONFIRMED,
        Status.CONFIRMED: Status.ON_THE_WAY,
        Status.ON_THE_WAY: Status.COMPLETED,
    }

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="orders")
    # Empty only when a vendor adds an order without a phone number.
    customer = models.ForeignKey(Customer, on_delete=models.RESTRICT, null=True, related_name="orders")
    number = models.PositiveIntegerField()  # Counts from 1001 inside each store.
    token = models.CharField(max_length=40, unique=True, default=make_token, editable=False)
    # Made when the checkout page opens. Sending the same page twice gives one order.
    form_key = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)

    status = models.CharField(max_length=12, choices=Status, default=Status.NEW)
    # Added by the vendor, for a sale made in a chat or in person. We only have their word for it,
    # so these are always shown as "Added by you".
    by_hand = models.BooleanField(default=False, db_default=False)
    payment = models.CharField(max_length=5, choices=Payment, blank=True)  # Empty: added by hand, not paid yet.
    is_paid = models.BooleanField(default=False)  # All of it.
    # Everything in "payments" added up, kept here so reports and lists don't have to. An order marked
    # paid before we kept payments has none, so is_paid always has the last word.
    paid_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0, db_default=0)
    # Credit: the vendor agreed that this customer can pay later, or bit by bit.
    on_credit = models.BooleanField(default=False, db_default=False)
    pay_by = models.DateField(null=True)
    # What the customer told us. Only the vendor can see their Mobile Money, so this never makes an order paid.
    claim = models.CharField(max_length=7, choices=Claim, blank=True, default="", db_default="")
    claimed_at = models.DateTimeField(null=True)
    claim_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True)  # Empty: all that's left.
    paid_from = models.CharField("name or number you paid from", max_length=60, blank=True, default="", db_default="")
    app = models.CharField("came from", max_length=10, choices=LinkTap.App, default=LinkTap.App.OTHER)

    name = models.CharField(max_length=80)
    zone_name = models.CharField("delivery area", max_length=60, blank=True)
    address = models.CharField("address or landmark", max_length=200)
    note = models.CharField(max_length=200, blank=True)
    fee = models.DecimalField(max_digits=8, decimal_places=2)
    total = models.DecimalField(max_digits=10, decimal_places=2)
    # The price of what came back. db_default: a site still running older code can go on saving orders.
    returned_value = models.DecimalField(max_digits=10, decimal_places=2, default=0, db_default=0)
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

    @property
    def can_claim(self):
        """Can the customer pay by Mobile Money now, and tell the vendor so?"""
        closed = self.status in (self.Status.CANCELLED, self.Status.RETURNED)
        shut = self.store.closed_at is not None  # Nobody should be sending money to a shop we closed.
        return bool(self.store.momo_number) and not shut and not self.is_paid and not closed and self.claim != self.Claim.SENT

    @property
    def title(self):
        """What it was, in a few words: "Blue Dress" or "Blue Dress and 2 more"."""
        lines = self.lines.all()
        more = f" and {len(lines) - 1} more" if len(lines) > 1 else ""
        return f"{lines[0].name}{more}"

    @property
    def can_review(self):
        """Only someone who really bought can review. Orders a vendor typed in don't count."""
        return not self.by_hand and self.status in (self.Status.COMPLETED, self.Status.RETURNED)

    @property
    def can_delete(self):
        """A vendor can take back what they typed, but never an order a customer placed."""
        return self.by_hand and not self.returned_value and not self.lines.filter(returned__gt=0).exists()

    @property
    def paid_with(self):
        return "Cash" if self.by_hand and self.payment == self.Payment.CASH else self.get_payment_display()

    @property
    def after_returns(self):
        return self.total - self.returned_value

    @property
    def left(self):
        """What the customer still has to pay."""
        return 0 if self.is_paid else max(self.after_returns - self.paid_amount, 0)

    @property
    def claimed(self):
        """How much the customer says they sent."""
        return min(self.claim_amount or self.left, self.left)

    @property
    def can_receive(self):
        """Can the vendor add a payment, or agree on paying later?"""
        return not self.is_paid and self.status not in (self.Status.CANCELLED, self.Status.RETURNED)

    @property
    def is_late(self):
        return bool(self.can_receive and self.pay_by and self.pay_by < timezone.localdate())

    @property
    def refund(self):
        """What the customer paid for things they no longer have."""
        given = self.paid_amount or (self.total if self.is_paid else 0)
        return given if self.status == self.Status.CANCELLED else max(given - self.after_returns, 0)

    def __str__(self):
        return f"Order {self.number}"


class OrderPayment(models.Model):
    """Money the vendor received for an order. An order can be paid bit by bit."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    method = models.CharField(max_length=5, choices=[("momo", "Mobile Money"), ("cash", "Cash")], blank=True)
    paid_on = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["paid_on", "pk"]
        constraints = [models.CheckConstraint(condition=Q(amount__gt=0), name="a_payment_is_more_than_nothing")]

    def __str__(self):
        return f"{self.amount} for {self.order}"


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
    # False when the vendor added the order and had already counted it off their stock.
    from_stock = models.BooleanField(default=True, db_default=True)
    # Totals of this line's returns, kept here so reports can add up sales in one simple step.
    returned = models.PositiveIntegerField(default=0, db_default=0)
    spoiled = models.PositiveIntegerField(default=0, db_default=0)  # Came back, but can't be sold again.

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.CheckConstraint(
                condition=Q(returned__lte=F("quantity"), spoiled__lte=F("returned")), name="no_more_back_than_was_sold"
            )
        ]

    @property
    def kept(self):
        return self.quantity - self.returned

    @property
    def subtotal(self):
        return self.price * self.quantity

    def __str__(self):
        return self.name


class Return(models.Model):
    """Something a customer sent back after their order was completed."""

    class Reason(models.TextChoices):
        SIZE = "size", "Wrong size"
        DAMAGED = "damaged", "Damaged or faulty"
        DIFFERENT = "different", "Not like the photo"
        MIND = "mind", "Changed their mind"
        OTHER = "other", "Something else"

    line = models.ForeignKey(OrderItem, on_delete=models.CASCADE, related_name="returns")
    quantity = models.PositiveIntegerField()
    can_resell = models.BooleanField()
    reason = models.CharField(max_length=10, choices=Reason)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["pk"]

    def __str__(self):
        return f"{self.quantity} x {self.line.name}"


class Review(models.Model):
    """What a customer thought, one for each finished order. Everyone can read it."""

    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="review")
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="reviews")
    item = models.ForeignKey(Item, on_delete=models.SET_NULL, null=True, related_name="reviews")
    stars = models.PositiveSmallIntegerField()
    words = models.CharField(max_length=400, blank=True)
    # Only we can hide one, in the admin, such as for insults. A vendor can't hide a bad review.
    is_hidden = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        constraints = [models.CheckConstraint(condition=Q(stars__gte=1, stars__lte=5), name="one_to_five_stars")]

    @property
    def first_name(self):
        """All we show in public."""
        return (self.order.name.split() or ["Customer"])[0]

    def __str__(self):
        return f"{self.stars} stars, order {self.order.number}"
