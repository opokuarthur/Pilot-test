import threading
import uuid
from datetime import timedelta

from django.db import connection
from django.test import TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from catalog.models import clean_app
from catalog.tests.helpers import STORAGES, make_item
from orders import reports
from orders.periods import period
from orders.forms import AddOrderForm
from orders.models import Customer, Order
from orders.services import add_order
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


def details(**changes):
    return {
        "form_key": uuid.uuid4(), "quantity": 1, "price": "200", "app": "whatsapp", "sold_on": timezone.localdate().isoformat(),
        "paid_with": "momo", "delivered": "on", "from_stock": "on", "customer_name": "", "phone": "", "address": "", "fee": "",
        **changes,
    }  # fmt: skip


class AddOrderTests(OrderTestCase):
    """The shirt sells for GH₵200 and costs GH₵117. Two are in stock."""

    def setUp(self):
        super().setUp()
        self.url = reverse("order_add_details", args=[self.item.pk])
        self.other = reverse("order_add_other")

    def add(self, url=None, **changes):
        data = details(**({} if url else {"size": self.size.pk}), **changes)
        return self.client.post(url or self.url, data, follow=True)

    def totals(self):
        totals = reports.totals(self.store, period("week"))
        return totals["sales"], totals["profit"], totals["sold"], totals["orders"]

    def test_a_sale_in_a_chat_counts_like_any_other(self):
        self.assertContains(self.client.get(reverse("orders")), reverse("order_add"))
        self.assertContains(self.client.get(reverse("order_add")), self.url)
        self.assertContains(self.client.get(self.url), "2 left")
        page = self.add(price="150")

        placed = Order.objects.get()
        self.assertContains(page, "Added by you")
        self.assertEqual((placed.number, placed.status, placed.is_paid, placed.by_hand), (1001, "completed", True, True))
        self.assertEqual((self.stock(), self.totals()), (1, (150, 33, 1, 1)))
        sales = self.client.get(reverse("sales"))
        self.assertContains(sales, "GH₵150 is from 1 order you added yourself")
        self.assertContains(sales, "1 order (1 added by you)")
        for name in ["dashboard", "orders"]:
            self.assertContains(self.client.get(reverse(name)), "added by you")
        self.assertContains(self.client.get(placed.get_absolute_url()), "Your order is completed")

    def test_orders_from_customers_are_not_marked(self):
        placed = order(self.item)
        for url in [reverse("orders"), reverse("order_detail", args=[placed.number])]:
            page = self.client.get(url)
            self.assertNotContains(page, "dded by you")
            self.assertNotContains(page, "Delete this order")

    def test_still_to_deliver_and_not_paid(self):
        self.add(delivered="", paid_with="no", fee="30", phone="0555550190", customer_name="Efua Test", address="Osu")

        placed = Order.objects.get()
        self.assertEqual((placed.status, placed.is_paid, placed.total), ("confirmed", False, 230))
        self.assertEqual(placed.customer.phone, "+233555550190")
        page = self.client.get(reverse("order_detail", args=[1001]))
        self.assertContains(page, "wa.me/233555550190")
        self.assertContains(page, "Mark as on the way")

    def test_same_phone_is_the_same_customer(self):
        order(self.item)
        self.add(phone="0555550190")
        self.assertEqual(Customer.objects.count(), 1)

    def test_past_sales_land_on_their_own_day(self):
        self.add(sold_on=(timezone.localdate() - timedelta(days=2)).isoformat())

        days = reports.chart(self.store, period("week"))["days"]
        self.assertEqual([day["sales"] for day in days], [0, 0, 0, 0, 200, 0, 0])

    def test_stock_already_counted(self):
        page = self.add(quantity=3)
        self.assertContains(page, "You have 2 left in stock")
        self.assertFalse(Order.objects.exists())

        self.add(quantity=3, from_stock="")
        self.assertEqual((self.stock(), self.totals()[0]), (2, 600))

    def test_things_that_were_never_posted(self):
        self.add(self.other, name="Old Bag", cost="40", price="100")
        self.add(self.other, name="Red Belt", cost="10", price="30", app="in_person")

        self.assertEqual(self.totals(), (130, 80, 2, 2))
        self.assertEqual([row["title"] for row in reports.by_item(self.store, period("week"))], ["Old Bag", "Red Belt"])
        self.assertEqual({row["label"] for row in reports.by_app(self.store, period("week"))}, {"WhatsApp", "In person"})
        page = self.client.get(reverse("order_detail", args=[1002]))
        self.assertContains(page, "in person")
        line = Order.objects.get(number=1002).lines.get()
        data = {"line": line.pk, "was": 0, "quantity": 1, "reason": "size", "can_resell": "yes"}
        page = self.client.post(reverse("order_return", args=[1002]), data, follow=True)
        self.assertContains(page, "Your sales are corrected")
        self.assertNotContains(page, "ack in stock")

    def test_bad_details_add_nothing(self):
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        theirs = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket").sizes.get()
        for bad in [
            {"quantity": 0}, {"price": "-1"}, {"price": "999999", "quantity": 9999}, {"app": ""}, {"app": "shop"},
            {"sold_on": tomorrow}, {"sold_on": "1999-01-01"}, {"phone": "12"}, {"size": theirs.pk}, {"size": ""},
            {"paid_with": "x"}, {"paid_with": ""}, {"fee": "-5"}, {"form_key": "x"},
        ]:  # fmt: skip
            with self.subTest(bad):
                self.client.post(self.url, details(**{"size": self.size.pk, "from_stock": "", **bad}))
                self.assertFalse(Order.objects.exists())

    def test_double_tap_adds_one(self):
        key = uuid.uuid4()
        self.add(form_key=key)
        self.add(form_key=key)

        self.assertEqual((Order.objects.count(), self.stock()), (1, 1))

    def test_delete_a_mistake(self):
        self.add(phone="0555550190")
        self.add(from_stock="")
        self.assertEqual(self.stock(), 1)
        for number in [1001, 1002]:
            self.client.post(reverse("order_delete", args=[number]))

        self.assertEqual((Order.objects.count(), Customer.objects.count(), self.stock()), (0, 0, 2))

    def test_deleting_after_cancelling_does_not_add_stock_twice(self):
        self.add(delivered="")
        self.client.post(reverse("order_cancel", args=[1001]))
        self.client.post(reverse("order_delete", args=[1001]))
        self.assertEqual(self.stock(), 2)

    def test_a_customers_order_can_never_be_deleted(self):
        placed = order(self.item)
        self.assertContains(self.client.post(reverse("order_delete", args=[placed.number]), follow=True), "deleted")
        self.assertTrue(Order.objects.exists())

    def test_vendors_stay_apart(self):
        self.add()
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)

        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.post(self.url, details(size=self.size.pk)).status_code, 404)
        self.assertEqual(self.client.post(reverse("order_delete", args=[1001])).status_code, 404)
        self.assertNotContains(self.client.get(reverse("order_add")), "Black Shirt")
        self.assertEqual(Order.objects.count(), 1)

    def test_in_person_never_comes_from_a_link(self):
        self.assertEqual(clean_app("in_person"), "other")


@override_settings(STORAGES=STORAGES)
class LastOneTests(TransactionTestCase):
    def test_customer_and_vendor_cannot_both_sell_the_last_one(self):
        store = make_store()
        item = make_item(store, stock=1)
        size = item.sizes.get()
        form = AddOrderForm(details(size=size.pk), item=item)
        self.assertTrue(form.is_valid(), form.errors)
        results = []

        def run(sell):
            try:
                sell()
                results.append("sold")
            except Exception as problem:
                results.append(type(problem).__name__)
            finally:
                connection.close()

        threads = [
            threading.Thread(target=run, args=[sell])
            for sell in (lambda: add_order(store, **form.details()), lambda: order(item))
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        size.refresh_from_db()
        self.assertEqual((sorted(results), size.stock), (["CannotOrder", "sold"], 0))
