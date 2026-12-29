import threading
import uuid
from decimal import Decimal

from django.db import connection
from django.test import TransactionTestCase, override_settings

from catalog.tests.helpers import STORAGES, make_item
from orders.models import Customer, Order
from orders.services import CannotOrder
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class CheckoutTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.zone = self.store.zones.create(name="Osu", fee="20")
        self.client.logout()  # Customers have no account.
        self.url = f"/ama-fashion/black-shirt/order/?size={self.size.pk}&from=snapchat"

    def buy(self, url=None, **changes):
        data = {
            "quantity": "2", "name": "Efua Test", "phone": "055 555 0190", "zone": self.zone.pk, "address": "Near school",
            "payment": "cash", "price_shown": "200.00", "form_key": uuid.uuid4(), **changes,
        }  # fmt: skip
        return self.client.post(url or self.url, data)

    def test_ordering(self):
        response = self.buy()

        placed = Order.objects.get()
        self.assertRedirects(response, f"/order/{placed.token}/")
        self.assertEqual((placed.number, placed.total, placed.app), (1001, Decimal("420"), "snapchat"))
        self.assertEqual(placed.customer.phone, "+233555550190")
        self.assertEqual(self.stock(), 0)

    def test_customer_cannot_choose_the_price(self):
        self.buy(price_shown="1")

        self.assertFalse(Order.objects.exists())

    def test_changed_price_is_shown_before_ordering(self):
        self.item.price = 250
        self.item.save()

        self.assertContains(self.buy(), "price has just changed")
        self.assertContains(self.buy(), 'name="price_shown" value="250.00"')

    def test_sending_the_page_twice_makes_one_order(self):
        key = uuid.uuid4()
        first, second = self.buy(quantity="1", form_key=key), self.buy(quantity="1", form_key=key)

        self.assertEqual(first.url, second.url)
        self.assertEqual((Order.objects.count(), self.stock()), (1, 1))

    def test_wrong_details_are_refused(self):
        other_zone = make_store("Kofi Wear", "kofi@example.com").zones.create(name="Tema", fee="1")
        wrong = [
            {"quantity": "3"}, {"quantity": "0"}, {"quantity": "-1"}, {"phone": "123"}, {"name": ""},
            {"zone": other_zone.pk}, {"payment": "free"}, {"payment": "momo"}, {"form_key": "x"},
        ]  # fmt: skip
        for changes in wrong:
            with self.subTest(changes):
                self.assertEqual(self.buy(**changes).status_code, 200)
        self.assertEqual((Order.objects.count(), self.stock()), (0, 2))

    def test_size_of_another_item_is_refused(self):
        other = make_item(self.store, "Cheap Socks", price=5).sizes.get()

        for size in [other.pk, "", "abc", "9" * 40]:
            response = self.client.get(f"/ama-fashion/black-shirt/order/?size={size}")
            self.assertRedirects(response, "/ama-fashion/black-shirt/")

    def test_hidden_item_cannot_be_ordered(self):
        self.item.is_published = False
        self.item.save()

        self.assertEqual(self.buy().status_code, 404)

    def test_same_phone_is_one_customer(self):
        self.buy(quantity="1")
        self.buy(quantity="1", phone="+233555550190", name="Efua T")

        self.assertEqual(Customer.objects.count(), 1)

    def test_one_phone_cannot_tie_up_all_the_stock(self):
        self.item.sizes.update(stock=20)
        for _ in range(5):
            self.buy(quantity="1")

        self.assertContains(self.buy(quantity="1"), "message the seller first")
        self.assertEqual(self.stock(), 15)

    def test_store_without_delivery_areas(self):
        self.zone.delete()
        self.buy(quantity="1", zone="")

        self.assertEqual(Order.objects.get().total, 200)


class TrackingTests(OrderTestCase):
    def test_page_hides_private_details(self):
        placed = order(self.item, address="Secret Street 5")
        self.client.logout()
        response = self.client.get(placed.get_absolute_url())

        self.assertContains(response, "GH₵200")
        for private in ["Secret Street 5", "555 0190", "5550190", "GH₵117", "117.00"]:  # Address, phone and the cost.
            self.assertNotContains(response, private)

    def test_mobile_money_details(self):
        self.store.momo_network, self.store.momo_number, self.store.momo_name = "mtn", "+233555550199", "Ama Test"
        self.store.save()

        response = self.client.get(order(self.item, payment="momo").get_absolute_url())
        self.assertContains(response, "055 555 0199")

    def test_order_number_does_not_open_the_page(self):
        placed = order(self.item)

        self.assertEqual(self.client.get(f"/order/{placed.number}/").status_code, 404)

    def test_editing_an_item_does_not_change_old_orders(self):
        placed = order(self.item)
        self.item.name, self.item.price = "New name", 999
        self.item.save()

        self.assertContains(self.client.get(placed.get_absolute_url()), "Black Shirt")
        self.assertEqual(placed.lines.get().price, 200)


@override_settings(STORAGES=STORAGES)
class LastItemTests(TransactionTestCase):
    """Uses real, separate database connections, like real customers do."""

    def test_eight_people_want_the_last_one(self):
        item = make_item(make_store(), stock=1)
        start, results = threading.Barrier(8), []

        def buy(number):
            try:
                start.wait(timeout=10)
                order(item.__class__.objects.get(pk=item.pk), phone=f"+23355555010{number}")
                results.append("bought")
            except CannotOrder:
                results.append("sold out")
            finally:
                connection.close()

        people = [threading.Thread(target=buy, args=[number]) for number in range(8)]
        for person in people:
            person.start()
        for person in people:
            person.join(timeout=20)

        self.assertEqual(sorted(results), ["bought"] + ["sold out"] * 7)
        self.assertEqual((Order.objects.count(), item.sizes.get().stock), (1, 0))
