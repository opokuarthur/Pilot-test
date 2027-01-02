from django.db import models

from stores.socials import ACTIVE_CHOICES


class EarlySeller(models.Model):
    """
    Someone who wants a shop before we open. It isn't an account: they open their shop themselves later.

    A number can be here twice. We keep both, because replacing the first would let anyone who knows a
    seller's number change what that seller told us.
    """

    class Sells(models.TextChoices):
        CLOTHES = "clothes", "Clothes"
        SHOES = "shoes", "Shoes"
        BAGS = "bags", "Bags"
        JEWELLERY = "jewellery", "Watches and jewellery"
        PERFUME = "perfume", "Perfume"
        BEAUTY = "beauty", "Beauty and skincare"
        HAIR = "hair", "Hair and wigs"
        KIDS = "kids", "Baby and kids"
        THRIFT = "thrift", "Thrift"
        PHONES = "phones", "Phones and gadgets"
        HOME = "home", "Home and kitchen"
        LIGHTS = "lights", "Lights and room decor"
        FOOD = "food", "Food and drinks"
        OTHER = "other", "Something else"

    name = models.CharField("your name", max_length=80)
    shop_name = models.CharField("shop name", max_length=80)
    whatsapp = models.CharField("WhatsApp number", max_length=20)
    sells = models.JSONField(default=list)
    sells_other = models.CharField("what else do you sell?", max_length=120, blank=True)
    apps = models.JSONField(default=list)
    page = models.CharField("your page", max_length=300, blank=True)
    town = models.CharField("where are you?", max_length=80, blank=True)
    hardest = models.TextField("what's the hardest part of selling online?", max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]

    def __str__(self):
        return f"{self.shop_name} ({self.name})"

    @property
    def sells_names(self):
        names = _names(self.sells, self.Sells.choices)
        return f"{names}: {self.sells_other}" if self.sells_other else names  # "Something else" is always last.

    @property
    def apps_names(self):
        return _names(self.apps, ACTIVE_CHOICES)

    @property
    def page_link(self):
        """Only a real web address becomes something to tap. A stranger typed this, so it could be anything."""
        text = self.page
        if any(letter.isspace() for letter in text) or text.startswith("@") or "." not in text:
            return ""
        if text.lower().startswith(("https://", "http://")):
            return text
        return "" if ":" in text else f"https://{text}"


def _names(chosen, choices):
    return ", ".join(label for value, label in choices if value in chosen)
