from datetime import timedelta

from django.utils import timezone

from catalog.models import Item
from orders.models import Order
from orders.tests.helpers import order

from .helpers import CatalogTestCase, make_item, make_store


class ShopFrontTests(CatalogTestCase):
    def fill(self, store=None, count=10):
        """A shop with items from two months ago, each GH₵50 dearer than the last."""
        items = [make_item(store or self.store, f"Thing {n}", stock=20, price=50 * n, cost=20) for n in range(1, count + 1)]
        Item.objects.filter(pk__in=[item.pk for item in items]).update(created_at=timezone.now() - timedelta(days=60))
        return items

    def rows(self, query=""):
        return self.client.get(self.store.get_absolute_url() + query).context["rows"]

    def sell(self, item, times, **changes):
        for _ in range(times):
            self.people = getattr(self, "people", 100) + 1  # One person can't have many orders waiting.
            placed = order(item, phone=f"+233555550{self.people}")
            Order.objects.filter(pk=placed.pk).update(**changes)

    def test_a_small_shop_stays_simple(self):
        self.fill(count=7)
        self.assertEqual(self.rows(), {})

    def test_best_sellers_come_from_real_orders(self):
        items = self.fill()
        self.sell(items[0], 2)
        self.sell(items[1], 4)
        self.assertEqual(self.rows()["best"], [])  # Two items aren't enough to call it a row.
        self.sell(items[2], 3)
        self.assertEqual(self.rows()["best"], [items[1], items[2], items[0]])

    def test_what_does_not_count_as_a_best_seller(self):
        items = self.fill()
        for item in items[:3]:
            self.sell(item, 2)
        self.sell(items[3], 5, by_hand=True)
        self.sell(items[4], 5, status="cancelled")
        self.sell(items[5], 5, created_at=timezone.now() - timedelta(days=100))
        items[0].sizes.update(stock=0)
        self.sell(items[6], 2)
        self.assertEqual(set(self.rows()["best"]), {items[1], items[2], items[6]})

    def test_another_shops_orders_never_show(self):
        self.fill()
        for item in self.fill(make_store("Kofi Fashion", "kofi@example.com"), 3):
            self.sell(item, 3)
        self.assertEqual(self.rows()["best"], [])

    def test_new_and_sale_rows(self):
        items = self.fill()
        self.assertIsNone(self.rows()["deal"])
        Item.objects.filter(pk=items[0].pk).update(old_price=100)
        Item.objects.filter(pk__in=[item.pk for item in items[:3]]).update(created_at=timezone.now())
        rows = self.rows()
        self.assertEqual((rows["deal"], len(rows["new"])), (items[0], 3))
        self.assertContains(self.client.get(self.store.get_absolute_url()), "Up to 50% off")
        Item.objects.filter(store=self.store).update(created_at=timezone.now())
        self.assertEqual(self.rows()["new"], [])  # Everything is new, so the row would say nothing.

    def test_tiles_lead_to_what_they_say(self):
        items = self.fill()
        Item.objects.filter(pk__in=[item.pk for item in items[:6]]).update(category="clothes")
        Item.objects.filter(pk__in=[item.pk for item in items[6:]]).update(category="shoes")
        tiles = self.rows()["tiles"]
        self.assertEqual([tile["label"] for tile in tiles], ["Clothes", "Shoes", "GH₵150 and under"])
        for tile in tiles:
            page = self.client.get(self.store.get_absolute_url() + tile["link"])
            self.assertEqual(page.context["page"].paginator.count, tile["count"])

    def test_sort_and_price(self):
        self.fill()
        found = self.client.get(self.store.get_absolute_url() + "?sort=high&under=300").context["page"].object_list
        self.assertEqual([int(item.price) for item in found], [300, 250, 200, 150, 100, 50])
        for strange in ["?under=-1", "?under=99999999999", "?sort=cost", "?under=\u0663"]:
            self.assertEqual(self.client.get(self.store.get_absolute_url() + strange).context["page"].paginator.count, 10)

    def test_hidden_items_never_show(self):
        items = self.fill()
        for item in items[:3]:
            self.sell(item, 2)
        Item.objects.filter(pk=items[1].pk).update(is_published=False)
        page = self.client.get(self.store.get_absolute_url())
        self.assertNotContains(page, "Thing 2<")
        self.assertEqual(page.context["rows"]["best"], [])
