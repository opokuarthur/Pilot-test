from datetime import timedelta

from django.db import connection
from django.urls import reverse
from django.utils import timezone

from catalog.tests.helpers import make_item
from orders import reports
from orders.periods import period
from orders.models import Order, Return
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class ReturnTests(OrderTestCase):
    """The shirt sells for GH₵200 and costs GH₵117. Two were bought, so none are left."""

    def setUp(self):
        super().setUp()
        self.order = order(self.item, quantity=2, app="tiktok")
        Order.objects.filter(pk=self.order.pk).update(status="completed", is_paid=True)
        self.line = self.order.lines.get()
        self.url = reverse("order_return", args=[self.order.number])
        self.page = reverse("order_detail", args=[self.order.number])

    def send(self, **changes):
        data = {"line": self.line.pk, "was": 0, "quantity": 1, "reason": "size", "can_resell": "yes", **changes}
        response = self.client.post(self.url, data, follow=True)
        self.order.refresh_from_db()
        return response

    def totals(self):
        totals = reports.totals(self.store, period("week"))
        return totals["sales"], totals["profit"], totals["sold"], totals["orders"]

    def test_one_of_two_comes_back(self):
        self.assertContains(self.client.get(self.page), "Record a return")
        self.assertContains(self.send(), "back in stock")

        self.assertEqual((self.order.status, self.order.after_returns, self.stock()), ("completed", 200, 1))
        self.assertEqual(self.totals(), (200, 83, 1, 1))
        self.assertContains(self.client.get(reverse("orders")), "Some returned")
        self.assertContains(self.client.get(reverse("sales")), "1 item came back")

    def test_everything_comes_back(self):
        self.send(quantity=2)

        self.assertEqual((self.order.status, self.stock()), ("returned", 2))
        self.assertEqual(self.totals(), (0, 0, 0, 0))
        self.assertEqual(reports.by_item(self.store, period("week")), [])
        self.assertEqual(reports.by_app(self.store, period("week")), [])
        page = self.client.get(self.page)
        self.assertContains(page, "Give the refund yourself")
        self.assertNotContains(page, "Record a return")

    def test_damaged_items_stay_out_of_stock_and_cost_the_vendor(self):
        self.send(quantity=2, can_resell="no", reason="damaged")

        self.assertEqual(self.stock(), 0)
        self.assertEqual(self.totals(), (0, -234, 0, 0))
        self.assertEqual(reports.by_item(self.store, period("week"))[0]["profit"], -234)
        self.assertContains(self.client.get(reverse("sales")), "GH₵234 for what can't be sold again")

    def test_returns_come_off_the_day_of_the_sale(self):
        Order.objects.filter(pk=self.order.pk).update(created_at=timezone.now() - timedelta(days=2))
        self.send()

        days = reports.chart(self.store, period("week"))["days"]
        self.assertEqual([day["sales"] for day in days], [0, 0, 0, 0, 200, 0, 0])

    def test_unpaid_orders_owe_less(self):
        Order.objects.filter(pk=self.order.pk).update(is_paid=False, fee=30, total=430)
        self.send()
        self.assertLessEqual({"total": 230, "orders": 1}.items(), reports.owed(self.store).items())
        self.assertContains(self.client.get(self.order.get_absolute_url()), "GH₵230")

        self.send(was=1)
        self.assertEqual(reports.owed(self.store)["total"], 0)
        self.assertContains(self.client.get(self.order.get_absolute_url()), "Nothing to pay")

    def test_customer_sees_it_but_not_the_reason_or_cost(self):
        self.send(quantity=2, reason="mind", can_resell="no")
        self.client.logout()

        page = self.client.get(self.order.get_absolute_url())
        self.assertContains(page, "You returned this order")
        self.assertContains(page, "Agree the refund with Ama Fashion")
        for private in ["Changed their mind", "sold again", "GH₵117", "GH₵234"]:
            self.assertNotContains(page, private)

    def test_double_tap_records_it_once(self):
        self.send()
        self.assertContains(self.send(), "Nothing was saved")

        self.assertEqual((Return.objects.count(), self.stock()), (1, 1))

    def test_bad_details_change_nothing(self):
        for bad in [{"quantity": 3}, {"quantity": 0}, {"quantity": "x"}, {"reason": "x"}, {"can_resell": ""}, {"was": ""}]:
            with self.subTest(bad):
                self.send(**bad)
                self.assertFalse(Return.objects.exists())

    def test_only_completed_orders(self):
        for status in ["new", "confirmed", "on_the_way", "cancelled"]:
            Order.objects.filter(pk=self.order.pk).update(status=status)
            self.assertNotContains(self.client.get(self.page), "Record a return")
            self.send()
            self.assertFalse(Return.objects.exists())

    def test_another_vendor_cannot_touch_it(self):
        kofi = make_store("Kofi Wear", "kofi@example.com")
        self.client.force_login(kofi.owner)
        self.assertEqual(self.send().status_code, 404)

        # Nor reach it through an order of their own with the same number.
        theirs = order(make_item(kofi, "Jacket"))
        Order.objects.filter(pk=theirs.pk).update(status="completed")
        self.assertEqual(theirs.number, self.order.number)
        self.assertEqual(self.send().status_code, 404)
        self.assertFalse(Return.objects.exists())

    def test_agreed_price_is_what_comes_off(self):
        self.order.lines.update(price=150)
        self.send()

        self.assertEqual(self.order.returned_value, 150)

    def test_deleted_item_can_still_come_back(self):
        self.client.post(reverse("item_delete", args=[self.item.pk]))
        self.assertContains(self.send(), "Return saved")

    def test_older_code_can_still_save_orders(self):
        """The two sites update one after the other, and share this database."""
        with connection.cursor() as cursor:
            cursor.execute(
                "select column_name, column_default from information_schema.columns "
                "where table_name in ('orders_order', 'orders_orderitem') "
                "and column_name in ('returned', 'spoiled', 'returned_value')"
            )
            defaults = dict(cursor.fetchall())
        self.assertEqual(len(defaults), 3)
        self.assertTrue(all(default is not None for default in defaults.values()))
