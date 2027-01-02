from importlib import import_module

from django.apps import apps
from django.test import SimpleTestCase
from django.urls import reverse

from catalog.kinds import KINDS, ONE_SIZE, in_order, size_words
from catalog.models import Item
from orders.tests.helpers import order
from stores.models import Store

from .helpers import CatalogTestCase, item_data, make_item, make_photo


class KindsListTests(SimpleTestCase):
    def test_every_kind_is_described_and_every_size_can_be_saved(self):
        self.assertEqual(list(KINDS), Item.Category.values)
        for key, kind in KINDS.items():
            with self.subTest(key):
                sizes = [size for _, group in kind["sizes"] for size in group]
                self.assertEqual(len(sizes), len({size.lower() for size in sizes}))  # A 36 waist isn't a 36 shoe.
                self.assertLessEqual(max(map(len, sizes)), 20)
                self.assertTrue(all(kind[words] for words in ["example", "one", "ask", "hint", "about"]))

    def test_only_clothes_come_in_letters(self):
        for key, kind in KINDS.items():
            sizes = {size for _, group in kind["sizes"] for size in group}
            self.assertEqual("M" in sizes, key in ("clothes", "thrift"), key)
        self.assertIn("42", KINDS["shoes"]["sizes"][0][1])
        self.assertIn("100ml", KINDS["perfume"]["sizes"][0][1])

    def test_saying_a_size(self):
        for size, words in {
            "M": "Size M", "xxl": "Size xxl", "3XL": "Size 3XL", "42": "Size 42", "45.5": "Size 45.5", "UK 10": "Size UK 10",
            "50ml": "50ml", "12 inches": "12 inches", "5m": "5m", "xs": "Size xs", "Small": "Small", "Waist 32": "Waist 32", ONE_SIZE: "",
        }.items():  # fmt: skip
            self.assertEqual(size_words(size), words)

    def test_sizes_go_from_small_to_big(self):
        for right in [
            ["S", "XL", "41", "42", "45.5", "30ml", "100ml", "Red"], ["Small", "Medium", "Large"], ["500g", "1kg"],
            ["3-6 months", "1-2 years", "11-12 years"], ["8 inches", "12 inches"], ["5m", "10m"], ["9W", "12W"], ["Waist 30", "Waist 32"], ["500ml", "1 litre"],
        ]:  # fmt: skip
            self.assertEqual(in_order(right[::-1]), right)
        self.assertEqual(in_order(["Red", "Blue", "M"]), ["M", "Red", "Blue"])


class KindsTests(CatalogTestCase):
    def test_the_kind_is_needed_because_it_decides_the_sizes(self):
        page = self.client.post(reverse("item_add"), item_data(photo=make_photo(), category=""))
        self.assertContains(page, "Choose what kind of item it is.")
        self.assertFalse(Item.objects.exists())

    def test_the_next_item_starts_with_the_same_kind(self):
        Store.objects.update(sells="clothes,perfume")
        self.assertContains(self.client.get(reverse("item_add")), '<option value="" selected>')
        self.client.post(reverse("item_add"), item_data(photo=make_photo(), category="perfume", size=["50ml"], stock=["3"]))
        self.assertContains(self.client.get(reverse("item_add")), '<option value="perfume" selected>')

    def test_sizes_are_kept_small_to_big(self):
        self.client.post(reverse("item_add"), item_data(photo=make_photo(), size=["50ml", "7ml", "10ml"], stock=["1", "2", "3"]))
        self.assertEqual([(size.size, size.stock) for size in Item.objects.get().sizes.all()], [("7ml", 2), ("10ml", 3), ("50ml", 1)])

    def test_a_customer_never_reads_about_sizes_that_do_not_fit_the_item(self):
        item = make_item(self.store, "Vanilla Mist", category="perfume")
        item.sizes.update(size="50ml")
        page = self.client.get(item.get_absolute_url())
        self.assertContains(page, "Choose a bottle size")
        size = item.sizes.get()
        page = self.client.get(reverse("checkout", args=[self.store.slug, item.slug]), {"size": size.pk})
        self.assertContains(page, "50ml, ")
        self.assertNotContains(page, "Size 50ml")

        item.sizes.update(size=ONE_SIZE)
        placed = order(item)
        page = self.client.get(placed.get_absolute_url())
        self.assertNotContains(page, ONE_SIZE)

    def test_something_else_gets_the_sellers_own_name(self):
        Store.objects.update(sells="other", sells_other="candles")
        make_item(self.store, "Rose Candle", category="other")
        make_item(self.store, "Blue Dress", category="clothes")
        self.assertContains(self.client.get("/ama-fashion/?category=clothes"), ">Candles</option>")

    def test_old_kinds_become_clothes_and_shops_keep_their_look(self):
        item = make_item(self.store, category="men")
        Store.objects.update(sells="women", theme="")
        import_module("catalog.migrations.0009_kinds_of_items").rename(apps, None)
        import_module("stores.migrations.0012_kinds_of_items").rename(apps, None)
        item.refresh_from_db()
        self.store.refresh_from_db()
        self.assertEqual((item.category, self.store.sells, self.store.look), ("clothes", "clothes", "labone"))
