from django.urls import reverse

from catalog.models import LinkTap
from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, make_item


class StorefrontTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store)
        self.client.logout()  # Customers have no account.

    def test_link_opens_the_item(self):
        response = self.client.get("/ama-fashion/black-shirt/?from=instagram")

        self.assertContains(response, "GH₵200")
        self.assertContains(response, "https://wa.me/233555550142?text=")
        self.assertContains(response, f'<meta property="og:image" content="http://testserver{self.item.photo.url}">')

    def test_customers_never_see_the_cost(self):
        for url in [self.item.get_absolute_url(), "/ama-fashion/"]:
            # A whole number, because a photo's random name may have these digits in it.
            self.assertNotRegex(self.client.get(url).content.decode(), r"\b117\b")

    def test_hidden_item_cannot_be_opened(self):
        self.item.is_published = False
        self.item.save()

        self.assertEqual(self.client.get(self.item.get_absolute_url()).status_code, 404)
        self.assertNotContains(self.client.get("/ama-fashion/"), "Black Shirt")

    def test_shop_shows_only_its_own_items(self):
        kofi = make_store("Kofi Wear", "kofi@example.com")
        make_item(kofi, "Jacket")

        self.assertNotContains(self.client.get("/ama-fashion/"), "Jacket")
        self.assertEqual(self.client.get("/ama-fashion/jacket/").status_code, 404)

    def test_sold_out(self):
        self.item.sizes.update(stock=0)

        self.assertNotContains(self.client.get(self.item.get_absolute_url()), "Order now")

    def test_shop_addresses_do_not_hide_our_own_pages(self):
        self.assertContains(self.client.get(reverse("login")), "Forgot your password?")


class TapTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store)

    def visit(self, app="instagram", **headers):
        self.client.get(f"{self.item.get_absolute_url()}?from={app}", headers=headers)

    def counts(self):
        return dict(LinkTap.objects.values_list("app", "count"))

    def test_each_visitor_counts_once_per_app(self):
        self.client.logout()
        self.visit()
        self.visit()
        self.visit("snapchat")
        self.client.logout()  # A new session, so a new visitor.
        self.visit()

        self.assertEqual(self.counts(), {"instagram": 2, "snapchat": 1})

    def test_made_up_app_counts_as_other(self):
        self.client.logout()
        self.visit("<script>")

        self.assertEqual(self.counts(), {"other": 1})

    def test_vendor_and_robots_do_not_count(self):
        self.visit()
        self.client.logout()
        self.visit(**{"user-agent": "WhatsApp/2.24 A"})
        self.visit(**{"user-agent": "facebookexternalhit/1.1"})

        self.assertEqual(self.counts(), {})
