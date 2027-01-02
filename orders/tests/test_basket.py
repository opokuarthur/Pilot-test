import threading
import uuid
from decimal import Decimal

from django.core import mail
from django.db import connection
from django.test import Client, TransactionTestCase, override_settings
from django.urls import reverse

from catalog.tests.helpers import STORAGES, make_item
from orders import reports
from orders.periods import period
from orders.models import Order, Review
from orders.services import place_basket
from stores.tests.test_store import make_store

from .helpers import OrderTestCase

BASKET, CHECKOUT = "/cart/ama-fashion/", "/cart/ama-fashion/order/"


class BasketTests(OrderTestCase):
    """A shirt at GH₵200 with two in stock, and shoes at GH₵300 with three."""

    def setUp(self):
        super().setUp()
        self.shoes = make_item(self.store, "Tan Loafer", price=300, cost=100, stock=3)
        self.shoe_size = self.shoes.sizes.get()
        self.buyer = Client()

    def choose(self, item, do="basket", **data):
        url = reverse("item_choose", args=[item.store.slug, item.slug])
        return self.buyer.post(url, {"size": item.sizes.get().pk, "from": "tiktok", "do": do, **data})

    def fill(self):
        for item in (self.item, self.shoes, self.shoes):
            self.choose(item)

    def order(self, **changes):
        page = self.buyer.get(CHECKOUT)
        hidden = {name: page.context["form"][name].value() for name in ("seen", "price_shown", "form_key")}
        data = {**hidden, "name": "Efua Test", "phone": "0555550190", "address": "Osu", "payment": "cash", **changes}
        with self.captureOnCommitCallbacks(execute=True):
            return self.buyer.post(CHECKOUT, data)

    def rows(self):
        return [(row["item"].name, row["quantity"]) for row in self.buyer.get(BASKET).context["rows"]]

    def stocks(self):
        self.shoe_size.refresh_from_db()
        return self.stock(), self.shoe_size.stock

    def test_buttons_on_the_item_page(self):
        size = self.size.pk
        self.assertEqual(self.choose(self.item, "order").url, f"/ama-fashion/black-shirt/order/?size={size}&from=tiktok")
        self.assertEqual(self.choose(self.item, "ask").url, f"/ama-fashion/black-shirt/offer/?size={size}&from=tiktok")
        self.assertRedirects(self.choose(self.item), BASKET)
        self.assertContains(self.buyer.get("/ama-fashion/"), "Your basket, 1 item")
        self.assertRedirects(self.choose(self.item, size=self.shoe_size.pk), "/ama-fashion/black-shirt/")

    def test_ordering_several_items_together(self):
        self.fill()
        self.assertContains(self.buyer.get(BASKET), "GH₵800")
        response = self.order()

        placed = Order.objects.get()
        self.assertRedirects(response, placed.get_absolute_url())
        self.assertEqual((placed.total, placed.app, placed.title), (800, "tiktok", "Black Shirt and 1 more"))
        self.assertEqual(sorted(placed.lines.values_list("name", "quantity")), [("Black Shirt", 1), ("Tan Loafer", 2)])
        self.assertEqual((self.stocks(), self.rows()), ((1, 1), []))
        (email,) = mail.outbox
        self.assertEqual(email.subject, "New order: Black Shirt and 1 more, GH₵800")
        self.assertIn("Tan Loafer, Size L: 2 x GH₵300", email.body)

        for url in [reverse("orders"), reverse("dashboard")]:
            self.assertContains(self.client.get(url), "Black Shirt and 1 more")
        self.client.post(reverse("order_move", args=[1001]), {"status": "new"})
        totals = reports.totals(self.store, period("week"))
        self.assertEqual((totals["orders"], totals["sold"], totals["sales"], totals["profit"]), (1, 3, 800, 483))
        self.assertEqual([app["orders"] for app in reports.by_app(self.store, period("week"))], [1])
        self.client.post(reverse("order_cancel", args=[1001]))
        self.assertEqual(self.stocks(), (2, 3))

    def test_double_tap_gives_the_same_order(self):
        self.fill()
        page = self.buyer.get(CHECKOUT)
        hidden = {name: page.context["form"][name].value() for name in ("seen", "price_shown", "form_key")}
        self.assertEqual(self.order(**hidden).url, self.buyer.post(CHECKOUT, {
            **hidden, "name": "Efua Test", "phone": "0555550190", "address": "Osu", "payment": "cash",
        }).url)  # fmt: skip
        self.assertEqual(Order.objects.count(), 1)

    def test_changing_the_basket(self):
        self.fill()
        for size, quantity in [(self.shoe_size.pk, "3"), (self.size.pk, "0"), ("999999", "2"), (self.shoe_size.pk, "-1"), ("x", "x")]:
            self.buyer.post(BASKET, {"size": size, "quantity": quantity})
        self.assertEqual(self.rows(), [("Tan Loafer", 3)])
        self.choose(self.shoes)
        self.assertEqual(self.rows(), [("Tan Loafer", 3)])  # Only three in stock.

    def test_a_change_since_they_looked_is_shown_first(self):
        self.fill()
        old = self.buyer.get(CHECKOUT).context["form"]["seen"].value()
        self.item.price = 250
        self.item.save()
        page = self.order(seen=old, price_shown="800")
        self.assertContains(page, "basket has just changed")
        self.assertContains(page, "GH₵850")
        self.assertFalse(Order.objects.exists())
        self.assertEqual(self.order().status_code, 302)
        self.assertEqual(Order.objects.get().total, Decimal(850))

    def test_all_or_nothing(self):
        self.fill()
        wanted = [(self.shoe_size.pk, 1, Decimal(300)), (self.size.pk, 9, Decimal(200))]
        details = {
            "form_key": uuid.uuid4(), "name": "E", "phone": "+233555550190", "zone": None, "address": "", "note": "",
            "payment": "cash", "app": "other",
        }  # fmt: skip
        with self.assertRaisesMessage(Exception, "Only 2 left of the Black Shirt"):
            place_basket(self.store, wanted, **details)
        self.assertEqual((self.stocks(), Order.objects.count()), ((2, 3), 0))

    def test_sold_out_and_deleted_items(self):
        self.fill()
        self.item.sizes.update(stock=0)
        self.assertContains(self.buyer.get(BASKET), "Sold out")
        self.order()
        self.assertEqual(Order.objects.get().title, "Tan Loafer")

        self.choose(self.shoes)
        self.shoes.is_published = False
        self.shoes.save()
        self.assertEqual(self.rows(), [])
        self.assertRedirects(self.buyer.get(CHECKOUT), BASKET)

    def test_each_shop_has_its_own_basket(self):
        theirs = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        self.fill()
        self.choose(theirs)

        self.assertNotContains(self.buyer.get(BASKET), "Jacket")
        page = self.buyer.get("/orders/")
        self.assertContains(page, "3 items, not ordered yet")
        self.assertContains(page, "/cart/kofi-wear/")
        self.order()
        self.assertEqual(Order.objects.get().store, self.store)
        self.assertContains(self.buyer.get("/cart/kofi-wear/"), "Jacket")
        self.assertContains(Client().get(BASKET), "Your basket is empty")

    def test_review_of_several_items_counts_for_the_shop(self):
        self.fill()
        self.order()
        Order.objects.update(status="completed")
        self.buyer.post(reverse("order_review", args=[Order.objects.get().token]), {"stars": "5", "words": "Great"})
        self.assertIsNone(Review.objects.get().item)
        self.assertContains(self.buyer.get("/ama-fashion/"), "Great")
        self.assertNotContains(self.buyer.get("/ama-fashion/black-shirt/"), "Great")


@override_settings(STORAGES=STORAGES)
class TwoBasketsTests(TransactionTestCase):
    def test_opposite_baskets_at_once(self):
        """Both want the last of the same two items. One wins everything, and neither hangs."""
        store = make_store()
        sizes = [make_item(store, name, stock=1).sizes.get() for name in ("Shirt", "Shoes")]
        results = []

        def buy(wanted, phone):
            try:
                place_basket(
                    store, [(size.pk, 1, Decimal(200)) for size in wanted], form_key=uuid.uuid4(), name="E", phone=phone,
                    zone=None, address="", note="", payment="cash", app="other",
                )  # fmt: skip
                results.append("ordered")
            except Exception as problem:
                results.append(type(problem).__name__)
            finally:
                connection.close()

        threads = [
            threading.Thread(target=buy, args=args)
            for args in [(sizes, "+233555550190"), (sizes[::-1], "+233555550191")]
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(results), ["CannotOrder", "ordered"])
