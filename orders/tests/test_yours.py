from datetime import timedelta

from django.test import Client
from django.utils import timezone

from catalog.tests.helpers import make_item
from offers import services
from offers.tests.test_offers import ask
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order

SHOP, ITEM, LIST = "/ama-fashion/", "/ama-fashion/black-shirt/", "/orders/ama-fashion/"


class WayBackTests(OrderTestCase):
    """A customer leaves their price request or order, then comes back to the shop."""

    def setUp(self):
        super().setUp()
        self.client = Client()

    def test_shop_leads_back_to_a_price_request(self):
        self.assertNotContains(self.client.get(SHOP), "waiting for an answer")
        offer = ask(self.item)
        self.client.get(offer.get_absolute_url())

        for page in (SHOP, ITEM, LIST):
            response = self.client.get(page)
            self.assertContains(response, "You asked for GH₵150, waiting for an answer")
            self.assertContains(response, offer.get_absolute_url())

        services.answer(self.store, offer.pk, "accept")
        self.assertContains(self.client.get(SHOP), "Your price is GH₵150")
        order(self.item, offer=offer, price_shown=150)
        offer.refresh_from_db()
        self.client.get(offer.order.get_absolute_url())
        self.assertContains(self.client.get(LIST), "Order sent")
        self.assertNotContains(self.client.get(LIST), offer.get_absolute_url())

    def test_every_answer_is_shown(self):
        offer = ask(self.item)
        self.client.get(offer.get_absolute_url())
        services.answer(self.store, offer.pk, "counter", 180)
        self.assertContains(self.client.get(SHOP), "The seller suggests GH₵180")

        offer.refresh_from_db()
        offer.expires_at = timezone.now() - timedelta(minutes=1)
        offer.save()
        self.assertContains(self.client.get(LIST), "This price has ended")
        self.assertContains(self.client.get(SHOP), "Your orders and requests</a></p>")

        services.answer(self.store, offer.pk, "decline")
        self.assertContains(self.client.get(LIST), "do GH₵150")

    def test_sold_out_request(self):
        self.client.get(ask(self.item).get_absolute_url())
        self.item.sizes.update(stock=0)
        self.assertContains(self.client.get(LIST), "No longer available")

    def test_nobody_else_sees_them(self):
        placed = order(self.item)
        self.client.get(placed.get_absolute_url())
        self.assertContains(self.client.get(SHOP), placed.get_absolute_url())

        self.assertContains(Client().get(LIST), "Nothing here yet")
        self.assertNotContains(Client().get(SHOP), placed.token)
        make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        for page in ("/kofi-wear/", "/kofi-wear/jacket/", "/orders/kofi-wear/"):
            self.assertNotContains(self.client.get(page), placed.token)

    def test_a_link_preview_remembers_nothing(self):
        robot = Client(headers={"user-agent": "WhatsApp/2.24"})
        robot.get(order(self.item).get_absolute_url())
        self.assertNotIn("yours", robot.session)

    def test_keeps_only_the_newest(self):
        self.item.sizes.update(stock=50)
        for number in range(12):
            self.client.get(order(self.item, phone=f"+2335555501{number:02}").get_absolute_url())
        self.assertEqual(len(self.client.session["yours"][str(self.store.pk)]), 10)
