import uuid
from decimal import Decimal

from django.urls import reverse

from orders.tests.helpers import order
from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, make_item


class RestockTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store, stock=4, cost=100)
        self.size = self.item.sizes.get()
        self.url = reverse("item_restock", args=[self.item.pk])

    def add(self, count="", **data):
        data = {"key": uuid.uuid4(), f"add_{self.size.pk}": count, **data}
        return self.client.post(self.url, data, follow=True)

    def stock(self):
        return {size.size: size.stock for size in self.item.sizes.all()}

    def test_new_stock_is_added_to_what_is_left(self):
        self.assertContains(self.client.get(self.url), "4 left")
        self.assertContains(self.add("10"), "10 added to Black Shirt. You now have 14.")
        self.assertEqual(self.stock(), {"L": 14})

    def test_a_sale_while_the_page_is_open_still_counts(self):
        self.client.get(self.url)
        order(self.item)
        self.add("10")
        self.assertEqual(self.stock(), {"L": 13})

    def test_sending_the_page_twice_adds_once(self):
        key = uuid.uuid4()
        self.add("10", key=key)
        self.assertContains(self.add("10", key=key), "already added")
        self.assertEqual(self.stock(), {"L": 14})

    def test_a_new_size(self):
        self.add(new_size="XL", new_count="3")
        self.assertEqual(self.stock(), {"L": 4, "XL": 3})

    def test_a_different_cost_becomes_the_average(self):
        sold = order(self.item)  # 3 left at GH₵100.
        self.assertContains(self.add("3", cost="120"), "Each one now counts as costing you GH₵110.")
        self.item.refresh_from_db()
        self.assertEqual(self.item.cost, Decimal("110"))
        self.assertEqual(sold.lines.get().cost, 100)

    def test_sold_out_items_take_the_new_cost(self):
        self.item.sizes.update(stock=0)
        self.add("5", cost="130")
        self.item.refresh_from_db()
        self.assertEqual(self.item.cost, 130)

    def test_no_cost_changes_nothing(self):
        self.add("5", cost="")
        self.item.refresh_from_db()
        self.assertEqual(self.item.cost, 100)

    def test_wrong_details_are_refused(self):
        for count, data in [("", {}), ("0", {}), ("-3", {}), ("9999", {}), ("x", {}), ("5", {"cost": "-1"}), ("5", {"key": ""}),
                            ("5", {"new_size": "l", "new_count": "2"}), ("5", {"new_size": "XL"}), ("5", {"new_count": "2"})]:  # fmt: skip
            with self.subTest(count=count, data=data):
                self.assertEqual(self.add(count, **data).status_code, 200)
                self.assertEqual(self.stock(), {"L": 4})

    def test_another_vendors_item_is_not_found(self):
        theirs = make_item(make_store("Kofi Wear", "kofi@example.com"), stock=2)
        url = reverse("item_restock", args=[theirs.pk])
        data = {"key": uuid.uuid4(), f"add_{theirs.sizes.get().pk}": "5"}
        self.assertEqual((self.client.get(url).status_code, self.client.post(url, data).status_code), (404, 404))
        # Slipping their size into my own item's page does nothing either.
        self.client.post(self.url, {**data, f"add_{self.size.pk}": "1"})
        self.assertEqual((theirs.sizes.get().stock, self.stock()), (2, {"L": 5}))
