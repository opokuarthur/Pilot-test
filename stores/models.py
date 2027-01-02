import uuid

from django.conf import settings
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone
from django.urls import reverse
from django.utils.functional import cached_property
from django.utils.text import slugify

from .colours import text_on
from .phones import whatsapp_link
from .socials import SOCIALS, profile_link
from .themes import DEFAULT_THEME, SUITS, THEME_CHOICES

# Shop addresses look like oursite.com/ama-fashion, so a shop can't take a word
# that one of our own pages uses, or may use later.
RESERVED_SLUGS = {
    "about", "account", "accounts", "admin", "api", "app", "blog", "buy", "cart", "checkout",
    "contact", "dashboard", "find-shop", "google", "help", "home", "item", "items", "join", "login", "logout", "media", "new",
    "healthz", "offer", "offers", "order", "orders", "owner", "password-reset", "photo", "pricing", "privacy", "report", "reset",
    "search", "settings", "shop", "shops", "signup", "start", "static", "store", "stores", "support", "terms",
    "themes", "track", "www",
}  # fmt: skip


def make_slug(name):
    """Turn "Ama Fashion" into "ama-fashion", adding a number if it is taken."""
    base = slugify(name)[:50].strip("-") or "my-shop"
    slug, number = base, 2
    while slug in RESERVED_SLUGS or Store.objects.filter(slug=slug).exists():
        slug, number = f"{base}-{number}", number + 1
    return slug


def cover_path(store, filename):
    """A random name, for the same reasons as item photos."""
    return f"covers/{uuid.uuid4().hex}.jpg"


def logo_path(store, filename):
    return f"logos/{uuid.uuid4().hex}.jpg"


class PublicStores(models.Manager):
    """The shops customers may visit: not ones we've closed, nor ones whose owner we've blocked."""

    def get_queryset(self):
        return super().get_queryset().filter(closed_at=None, owner__is_active=True)


class Store(models.Model):
    """
    One vendor's business. Everything a vendor owns hangs from their store,
    which is how we keep vendors apart.
    """

    class Network(models.TextChoices):
        MTN = "mtn", "MTN MoMo"
        TELECEL = "telecel", "Telecel Cash"
        AT = "at", "AT Money"

    owner = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="store")
    name = models.CharField("shop name", max_length=60)
    # Set once. Changing it would break every link the vendor has already shared.
    slug = models.SlugField("shop address", max_length=60, unique=True, editable=False)
    # Some of Item.Category, with commas between. It picks their first look and the sizes we offer when they post.
    sells = models.CharField("what do you sell?", max_length=160, blank=True, default="", db_default="")
    # Only with "Something else": what it is, in their own words. Customers see it as a name for those items.
    sells_other = models.CharField("what else do you sell?", max_length=40, blank=True, default="", db_default="")
    tagline = models.CharField("one line about your shop", max_length=120, blank=True)
    cover = models.ImageField("cover photo", upload_to=cover_path, blank=True)
    headline = models.CharField("big words on your cover", max_length=40, blank=True)
    logo = models.ImageField("logo", upload_to=logo_path, blank=True)
    # Empty until the vendor chooses. See themes.py.
    theme = models.CharField(max_length=20, choices=THEME_CHOICES, blank=True)
    # The pattern matters: this value is written into the page's styles.
    colour = models.CharField(
        "shop colour",
        max_length=7,
        default="#153d30",
        validators=[RegexValidator(r"^#[0-9a-fA-F]{6}\Z", "Choose a colour.")],
    )
    whatsapp = models.CharField("WhatsApp", max_length=20, blank=True)
    # Names, such as "ama.fashion", or a short link's code, such as "share/1AbCdE". See socials.py.
    instagram = models.CharField("Instagram", max_length=60, blank=True)
    tiktok = models.CharField("TikTok", max_length=60, blank=True)
    snapchat = models.CharField("Snapchat", max_length=60, blank=True)
    facebook = models.CharField("Facebook", max_length=60, blank=True)
    x = models.CharField("X", max_length=60, blank=True)
    most_active = models.JSONField(default=list, blank=True)  # Such as ["instagram", "whatsapp"].
    momo_network = models.CharField("Mobile Money network", max_length=10, choices=Network, blank=True)
    momo_number = models.CharField("Mobile Money number", max_length=20, blank=True)
    momo_name = models.CharField("name on the Mobile Money account", max_length=80, blank=True)
    momo_only = models.BooleanField("customers must pay before I deliver", default=False, db_default=False)
    # Off until the vendor chooses it: their customers are their own.
    is_listed = models.BooleanField("show my shop in Explore shops", default=False)
    email_alerts = models.BooleanField("email me new orders and price requests", default=True, db_default=True)
    returns = models.TextField("returns and exchanges", max_length=300, blank=True)
    # Set by us, in the admin, for a shop that breaks the rules. The vendor can still log in and finish their orders.
    closed_at = models.DateTimeField("closed by TapnBuy", null=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = models.Manager()
    public = PublicStores()

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = make_slug(self.name)
        super().save(*args, **kwargs)

    def get_absolute_url(self):
        return reverse("shop_page", args=[self.slug])

    @property
    def pay_words(self):
        if self.momo_only and self.momo_number:
            return "Mobile Money, before delivery"
        return "Mobile Money or cash" if self.momo_number else "Cash on delivery"

    @property
    def look(self):
        """The theme to draw this shop with."""
        return self.theme or SUITS.get(next(iter(self.kinds), ""), DEFAULT_THEME)

    @property
    def kinds(self):
        """What they sell, as a list of names from Item.Category."""
        return [kind for kind in self.sells.split(",") if kind]

    @cached_property
    def is_small(self):
        """With only a few items, everything is in view, so search and filters just get in the way."""
        return self.items.filter(is_published=True).count() < 5

    @property
    def text_colour(self):
        """What to write with on top of the shop's colour."""
        return text_on(self.colour)

    @property
    def initials(self):
        """Stands in for a logo."""
        words = [word for word in self.name.split() if word[0].isalnum()]
        return "".join(word[0] for word in words[:2]).upper()

    @property
    def momo(self):
        """Where customers send their money."""
        return self.momo_network, self.momo_number, self.momo_name

    def contacts(self, message=""):
        """
        Every way to message this shop, with the apps the vendor uses most at the front. Only WhatsApp
        can type the message for the customer.
        """
        ways = self.socials
        if self.whatsapp:
            ways.insert(0, {
                "app": "whatsapp", "label": "WhatsApp", "name": "", "url": whatsapp_link(self.whatsapp, message),
                "active": "whatsapp" in self.most_active,
            })  # fmt: skip
        return sorted(ways, key=lambda way: not way["active"])

    @property
    def socials(self):
        """The accounts to show customers, with the ones the vendor uses most at the front."""
        accounts = [
            {"app": app, "label": label, "name": "" if "/" in saved else saved, "url": profile_link(app, saved)}
            for app, (label, _, _) in SOCIALS.items()
            if (saved := getattr(self, app))
        ]
        for account in accounts:
            account["active"] = account["app"] in self.most_active
        return sorted(accounts, key=lambda account: not account["active"])

    @property
    def new_order_count(self):
        return self.orders.filter(status="new").count()

    @property
    def payments_to_check(self):
        """Orders whose customer says they've paid."""
        return self.orders.filter(claim="sent")

    @property
    def late_credit_count(self):
        """Customers who said they'd finish paying by a day that has passed."""
        open_orders = self.orders.filter(is_paid=False, pay_by__lt=timezone.localdate())
        return open_orders.exclude(status__in=["new", "cancelled", "returned"]).count()

    @property
    def order_alert_count(self):
        return self.orders.filter(models.Q(status="new") | models.Q(claim="sent")).count()

    @property
    def processing_order_count(self):
        return self.orders.filter(status__in=["confirmed", "on_the_way"]).count()

    @property
    def waiting_offer_count(self):
        return self.offers.filter(status="waiting").count()

    def __str__(self):
        return self.name


class DeliveryZone(models.Model):
    """An area the vendor delivers to, and what it costs."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="zones")
    name = models.CharField("area", max_length=60)
    fee = models.DecimalField("delivery fee (GH₵)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])

    class Meta:
        ordering = ["fee", "name"]
        constraints = [
            models.UniqueConstraint("store", Lower("name"), name="one_zone_per_name_in_a_store"),
        ]

    def __str__(self):
        return self.name


class Report(models.Model):
    """Someone told us about a shop that may be breaking the rules."""

    class Reason(models.TextChoices):
        SCAM = "scam", "I paid and got nothing"
        FAKE = "fake", "Fake or stolen goods"
        BANNED = "banned", "Something that isn't allowed to be sold"
        COPIED = "copied", "My photo, name or design is being used"
        PRIVATE = "private", "My personal details are shown"
        OTHER = "other", "Something else"

    # The report outlives the shop, because a dishonest vendor can delete theirs.
    store = models.ForeignKey(Store, on_delete=models.SET_NULL, null=True, related_name="reports")
    shop_name = models.CharField(max_length=60)
    reason = models.CharField("what's wrong?", max_length=10, choices=Reason)
    details = models.TextField("tell us what happened", max_length=1000)
    contact = models.CharField("your phone or email", max_length=120, blank=True)
    done_at = models.DateTimeField("dealt with", null=True, blank=True)
    note = models.TextField("what we did", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]

    def __str__(self):
        return f"{self.get_reason_display()}, {self.shop_name}"
