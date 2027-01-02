from django.test import Client, override_settings

from catalog.models import LinkTap
from offers.tests.test_offers import ask
from orders.tests.helpers import order
from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, make_item


@override_settings(EXPLORE=True)
class MarketTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.client.logout()
        self.store.is_listed = True
        self.store.save()
        self.dress = make_item(self.store, "Blue Dress", category="clothes", price=300)
        self.shoe = make_item(self.store, "Tan Loafer", category="shoes", price=100)
        self.hidden_store = make_store("Kofi Wear", "kofi@example.com")
        make_item(self.hidden_store, "Private Jacket", category="bags")

    def names(self, **query):
        return [item.name for item in self.client.get("/items/", query).context["page"]]

    def test_only_items_people_can_buy_from_listed_shops(self):
        make_item(self.store, "Sold Out Cap", stock=0)
        make_item(self.store, "Unpublished Cap", is_published=False)
        page = self.client.get("/items/")

        self.assertEqual(self.names(), ["Tan Loafer", "Blue Dress"])
        self.assertContains(page, "Ama Fashion")
        self.assertNotRegex(page.content.decode(), r"\b117\b")  # What it cost. Photo names may have these digits.
        self.assertEqual([key for key, _ in page.context["categories"]], ["clothes", "shoes"])

    def test_filter_search_and_sort(self):
        self.assertEqual(self.names(category="shoes"), ["Tan Loafer"])
        self.assertEqual(self.names(category="nonsense", sort="nonsense"), ["Tan Loafer", "Blue Dress"])
        self.assertEqual(self.names(q="dress"), ["Blue Dress"])
        self.assertEqual(self.names(q="ama fash", sort="high"), ["Blue Dress", "Tan Loafer"])
        self.assertEqual(self.names(q="jacket"), [])
        self.assertContains(self.client.get("/items/?category=bags"), "Nothing matches")

    def test_visits_are_credited_to_tapnbuy(self):
        self.assertContains(self.client.get("/items/"), "/ama-fashion/blue-dress/?from=market")
        self.client.get("/ama-fashion/blue-dress/?from=market")
        self.assertEqual(LinkTap.objects.get().app, "market")

    def test_a_shop_can_be_narrowed_by_category(self):
        page = self.client.get("/ama-fashion/?category=clothes")
        self.assertContains(page, "Blue Dress")
        self.assertNotContains(page, "Tan Loafer")
        self.assertContains(page, '<option value="shoes"')

    def test_my_orders_covers_every_shop_but_only_this_browser(self):
        theirs = self.hidden_store.items.get()
        things = [order(self.dress), order(theirs), ask(self.shoe)]
        for thing in things:
            self.client.get(thing.get_absolute_url())

        page = self.client.get("/orders/")
        self.assertEqual([len(rows) for _, rows in page.context["parts"]], [1, 2, 0])
        for thing in things:
            self.assertContains(page, thing.get_absolute_url())
            self.assertNotContains(Client().get("/orders/"), thing.token)
