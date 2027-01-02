import uuid

from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F
from django.db.models.functions import Lower
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.utils.text import slugify

from stores.models import Store

from . import kinds


def photo_path(item, filename):
    """A random name, so nobody can guess photo addresses or see the original file name."""
    return f"items/{uuid.uuid4().hex}.jpg"


class LiveItems(models.Manager):
    """
    Items that aren't deleted. This is the default, so store.items and Item.objects can
    never show a deleted one by accident. Past orders still reach theirs with line.item.
    """

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at=None)


class Item(models.Model):
    """One photo a vendor posts. A black shirt and a white shirt are two items."""

    class Category(models.TextChoices):
        """What it is, not who it's for, because that decides which sizes it can have. See kinds.py."""

        CLOTHES = "clothes", "Clothes"
        SHOES = "shoes", "Shoes"
        THRIFT = "thrift", "Thrift"
        BAGS = "bags", "Bags"
        ACCESSORIES = "accessories", "Accessories"
        PERFUME = "perfume", "Perfume"
        BEAUTY = "beauty", "Beauty and skincare"
        HAIR = "hair", "Hair and wigs"
        PHONES = "phones", "Phones and gadgets"
        HOME = "home", "Home and kitchen"
        LIGHTS = "lights", "Lights and room decor"
        FOOD = "food", "Food and drinks"
        OTHER = "other", "Something else"

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="items")
    name = models.CharField("what is it?", max_length=80)
    # Set once, like the shop's address, so shared links keep working.
    slug = models.SlugField(max_length=90, editable=False)
    photo = models.ImageField(upload_to=photo_path)
    category = models.CharField("what kind of item is it?", max_length=12, choices=Category, blank=True, db_default="")
    price = models.DecimalField(
        "selling price (GH₵)", max_digits=8, decimal_places=2, validators=[MinValueValidator(1)]
    )
    # Private. Only the vendor may see what an item cost them.
    cost = models.DecimalField(
        "what it cost you (GH₵)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)]
    )
    old_price = models.DecimalField(
        "old price, if this is on sale (GH₵)", max_digits=8, decimal_places=2, null=True, blank=True
    )
    description = models.TextField(max_length=600, blank=True)
    can_bargain = models.BooleanField("customers can ask for a better price", default=True)
    is_published = models.BooleanField("customers can see this item", default=True)
    # Set by us, in the admin, for something that isn't allowed. The vendor can't show it again.
    taken_down = models.BooleanField("taken down by TapnBuy", default=False, db_default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    # Only for items with orders or price requests. The rest are really deleted. See services.py.
    deleted_at = models.DateTimeField(null=True, editable=False)

    objects = LiveItems()
    everything = models.Manager()

    class Meta:
        ordering = ["-created_at", "-pk"]
        constraints = [
            models.UniqueConstraint(fields=["store", "slug"], name="one_item_per_address_in_a_store"),
        ]

    def save(self, *args, **kwargs):
        if self.taken_down:
            self.is_published = False
        if not self.slug:
            base = slugify(self.name) or "item"
            slug, number = base, 2
            while Item.everything.filter(store=self.store, slug=slug).exists():
                slug, number = f"{base}-{number}", number + 1
            self.slug = slug
        super().save(*args, **kwargs)

    def get_absolute_url(self):
        return reverse("item_page", args=[self.store.slug, self.slug])

    # These add up in Python so that prefetch_related can load a whole page of items at once.
    @property
    def stock(self):
        return sum(size.stock for size in self.sizes.all())

    @property
    def percent_off(self):
        if not self.old_price or self.old_price <= self.price:
            return 0
        return round((self.old_price - self.price) / self.old_price * 100)

    @property
    def tap_count(self):
        return sum(tap.count for tap in self.taps.all())

    def __str__(self):
        return self.name


class ItemSize(models.Model):
    """How many are left in one size. An item without sizes has a single "One size"."""

    ONE_SIZE = kinds.ONE_SIZE

    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="sizes")
    size = models.CharField(max_length=20)
    stock = models.PositiveIntegerField(default=1)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "pk"]
        constraints = [models.UniqueConstraint("item", Lower("size"), name="one_row_per_size_of_an_item")]

    def __str__(self):
        return self.size


class LinkTap(models.Model):
    """How many people looked at an item, by the app that brought them, per day. See sources.py."""

    class App(models.TextChoices):
        INSTAGRAM = "instagram", "Instagram"
        SNAPCHAT = "snapchat", "Snapchat"
        WHATSAPP = "whatsapp", "WhatsApp"
        TIKTOK = "tiktok", "TikTok"
        FACEBOOK = "facebook", "Facebook"
        X = "x", "X"
        SHOP = "shop", "Your shop page"
        MARKET = "market", "TapnBuy's Shop all page"
        IN_PERSON = "in_person", "In person"  # Only for orders the vendor adds. Never in a link.
        OTHER = "other", "Somewhere else"

    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="taps")
    app = models.CharField(max_length=10, choices=App)
    day = models.DateField(default=timezone.localdate)
    count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["item", "app", "day"], name="one_tap_count_per_item_app_and_day"),
        ]

    @classmethod
    def add(cls, item, app):
        row, _ = cls.objects.get_or_create(item=item, app=app, day=timezone.localdate())
        # F() lets the database do the adding, so two taps at the same moment both count.
        cls.objects.filter(pk=row.pk).update(count=F("count") + 1)


def clean_app(value):
    """The app named in a link. Anything we don't know counts as "other"."""
    return value if value in LinkTap.App.values and value != LinkTap.App.IN_PERSON else LinkTap.App.OTHER.value


class StoredPhoto(models.Model):
    """A photo kept in the database, for the free test version only. See storage.py."""

    name = models.CharField(max_length=100, unique=True)
    data = models.BinaryField()

    def __str__(self):
        return self.name


def find_public_item(store_slug, item_slug):
    """An item customers may see, or a 404."""
    items = Item.objects.select_related("store")
    return get_object_or_404(items, store__in=Store.public.filter(slug=store_slug), slug=item_slug, is_published=True)


def find_size(item, value):
    """The size named in a link, if it belongs to this item. Otherwise None."""
    value = value or ""
    if value.isascii() and value.isdigit() and len(value) < 19:
        return item.sizes.filter(pk=value).first()
    return None
