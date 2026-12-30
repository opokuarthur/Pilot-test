from django.db import models


class Shopper(models.Model):
    """
    A customer's own account, for every shop. It's optional: anyone can order without one.

    It is kept apart from accounts.User, which is for vendors, so signing in here can never open a
    dashboard. It's also not orders.Customer, which is one vendor's own record of a buyer. Vendors
    never see this, not even that it exists.
    """

    email = models.EmailField(unique=True)  # Always lowercase. See accounts.models.clean_email.
    name = models.CharField("your name", max_length=80, blank=True)
    phone = models.CharField("phone number", max_length=20, blank=True)
    address = models.CharField("address or landmark", max_length=200, blank=True)
    baskets = models.JSONField(default=dict, blank=True)  # The same shape as in the session. See orders/basket.py.
    # What they ordered or opened by its private link. Two people with the same link can both keep it.
    orders = models.ManyToManyField("orders.Order", related_name="+", blank=True)
    offers = models.ManyToManyField("offers.PriceRequest", related_name="+", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.email
