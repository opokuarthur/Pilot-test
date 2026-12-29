from django.urls import reverse

from catalog.tests.helpers import make_item
from orders.models import Order
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class VendorOrderTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.order = order(self.item, quantity=2)

    def send(self, action, **data):
        self.client.post(reverse(action, args=[self.order.number]), data)
        self.order.refresh_from_db()

    def test_order_moves_through_every_step(self):
        for now, after in [("new", "confirmed"), ("confirmed", "on_the_way"), ("on_the_way", "completed")]:
            self.send("order_move", status=now)
            self.assertEqual(self.order.status, after)
        self.send("order_move", status="completed")
        self.assertEqual(self.order.status, "completed")

    def test_double_tap_moves_one_step(self):
        self.send("order_move", status="new")
        self.send("order_move", status="new")

        self.assertEqual(self.order.status, "confirmed")

    def test_cancelling_puts_stock_back_once(self):
        self.assertEqual(self.stock(), 0)
        self.send("order_cancel")
        self.send("order_cancel")

        self.assertEqual((self.order.status, self.stock()), ("cancelled", 2))

    def test_completed_order_cannot_be_cancelled(self):
        Order.objects.update(status="completed")
        self.send("order_cancel")

        self.assertEqual((self.order.status, self.stock()), ("completed", 0))

    def test_mark_as_paid_and_back(self):
        self.send("order_paid", paid="yes")
        self.assertTrue(self.order.is_paid)
        self.send("order_paid")
        self.assertFalse(self.order.is_paid)

    def test_text_from_a_customer_cannot_run_as_code(self):
        Order.objects.update(name="<script>alert(1)</script>", note="<img src=x onerror=alert(1)>")

        for url in [reverse("orders"), reverse("order_detail", args=[1001]), reverse("dashboard")]:
            response = self.client.get(url)
            self.assertNotContains(response, "<script>alert(1)")
            self.assertNotContains(response, "<img src=x")


class OrderIsolationTests(OrderTestCase):
    """Order numbers repeat between stores, so these pages need extra care."""

    def setUp(self):
        super().setUp()
        self.order = order(self.item, name="Amas Customer")
        self.kofi = make_store("Kofi Wear", "kofi@example.com")
        self.client.force_login(self.kofi.owner)

    def test_another_vendors_order_gives_a_404(self):
        self.assertEqual(self.client.get(reverse("order_detail", args=[1001])).status_code, 404)
        for action in ["order_move", "order_cancel", "order_paid"]:
            response = self.client.post(reverse(action, args=[1001]), {"status": "new", "paid": "yes"})
            self.assertEqual(response.status_code, 404)

        self.order.refresh_from_db()
        self.assertEqual((self.order.status, self.order.is_paid), ("new", False))
        for page in ["orders", "dashboard"]:
            self.assertNotContains(self.client.get(reverse(page)), "Amas Customer")

    def test_same_number_opens_and_changes_only_your_own(self):
        own = order(make_item(self.kofi, "Jacket"), name="Kofis Customer")
        self.assertEqual(own.number, self.order.number)

        response = self.client.get(reverse("order_detail", args=[1001]))
        self.assertContains(response, "Kofis Customer")
        self.assertNotContains(response, "Amas Customer")

        self.client.post(reverse("order_cancel", args=[1001]))
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "new")
