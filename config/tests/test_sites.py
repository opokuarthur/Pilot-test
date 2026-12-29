from django.test import override_settings
from django.urls import get_resolver, reverse

from catalog.models import LinkTap
from catalog.tests.helpers import CatalogTestCase, make_item
from config.sites import CUSTOMER_PAGES
from offers.tests.test_offers import ask
from orders.tests.helpers import order

ADDRESSES = {"VENDOR_URL": "https://sell.example.com", "CUSTOMER_URL": "https://shop.example.com"}


class SiteTestCase(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store)


@override_settings(SITE="customer", **ADDRESSES)
class CustomerSiteTests(SiteTestCase):
    def test_customers_can_shop(self):
        for url in ["/", "/ama-fashion/", "/ama-fashion/black-shirt/", order(self.item).get_absolute_url()]:
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_vendor_pages_go_to_the_vendor_site(self):
        # Even for a logged-in vendor.
        for name in ["login", "signup", "dashboard", "items", "orders", "offers", "admin:index"]:
            response = self.client.get(reverse(name))
            self.assertRedirects(response, ADDRESSES["VENDOR_URL"] + reverse(name), fetch_redirect_response=False)

    def test_vendor_actions_do_not_work_here(self):
        placed = order(self.item)
        for name in ["order_move", "order_cancel", "order_paid"]:
            self.assertEqual(self.client.post(reverse(name, args=[placed.number]), {"status": "new"}).status_code, 404)
        placed.refresh_from_db()
        self.assertEqual((placed.status, placed.is_paid), ("new", False))

    def test_find_a_shop(self):
        for name in ["Ama Fashion", "ama-fashion", "https://shop.example.com/ama-fashion/"]:
            self.assertRedirects(self.client.get("/shops/", {"name": name}), "/ama-fashion/")
        response = self.client.get("/shops/", {"name": "<b>No Shop</b>"})
        self.assertContains(response, "can't find")
        self.assertNotContains(response, "<b>No Shop</b>")

    def test_only_shops_that_chose_it_are_listed(self):
        self.assertNotContains(self.client.get("/shops/"), "Ama Fashion")

        self.store.is_listed = True
        self.store.save()
        for query in ["", "?name=ama"]:
            self.assertContains(self.client.get(f"/shops/{query}"), 'href="/ama-fashion/"')
        self.assertNotContains(self.client.get("/shops/?name=kofi"), "Ama Fashion")

        self.item.is_published = False
        self.item.save()
        self.assertNotContains(self.client.get("/shops/"), "Ama Fashion")  # Nothing to show yet.


@override_settings(SITE="vendor", **ADDRESSES)
class VendorSiteTests(SiteTestCase):
    def test_vendors_can_work(self):
        for name in ["home", "dashboard", "items", "orders", "offers", "store_edit"]:
            self.assertEqual(self.client.get(reverse(name)).status_code, 200, name)

    def test_old_links_go_to_the_customer_site(self):
        response = self.client.get("/ama-fashion/black-shirt/?from=instagram")

        expected = "https://shop.example.com/ama-fashion/black-shirt/?from=instagram"
        self.assertRedirects(response, expected, fetch_redirect_response=False)

    def test_nobody_can_order_here(self):
        size = self.item.sizes.get()
        self.assertEqual(self.client.post(f"/ama-fashion/black-shirt/order/?size={size.pk}").status_code, 404)

    def test_every_link_for_customers_uses_their_site(self):
        placed, offer = order(self.item), ask(self.item)
        self.client.post(reverse("offer_answer", args=[offer.pk]), {"action": "accept"})
        shop = "https://shop.example.com/ama-fashion/"

        self.assertContains(self.client.get(reverse("dashboard")), f'href="{shop}?from=preview"')
        self.assertContains(self.client.get(reverse("item_share", args=[self.item.pk])), f"{shop}black-shirt/?from=tiktok")
        for url in [reverse("order_detail", args=[placed.number]), reverse("offers")]:
            page = self.client.get(url)
            self.assertContains(page, "https%3A//shop.example.com/")
            self.assertNotContains(page, "testserver")


class PageListTests(SiteTestCase):
    def test_customer_pages_exist(self):
        self.assertLessEqual(CUSTOMER_PAGES, {key for key in get_resolver().reverse_dict if isinstance(key, str)})

    def test_vendor_preview_is_not_counted(self):
        self.client.logout()
        self.client.get("/ama-fashion/black-shirt/?from=preview")

        self.assertFalse(LinkTap.objects.exists())


class ShopFilterTests(SiteTestCase):
    def setUp(self):
        super().setUp()
        dress = make_item(self.store, "Red Dress", price=150, old_price=200)
        dress.sizes.update(size="M")
        make_item(self.store, "Secret Coat", is_published=False)
        self.client.logout()

    def found(self, query):
        return [item.name for item in self.client.get(f"/ama-fashion/?{query}").context["page"]]

    def test_sizes_are_in_their_usual_order(self):
        for size in ["XL", "42", "S"]:
            self.store.items.get(name="Red Dress").sizes.create(size=size, stock=1)

        self.assertEqual(self.client.get("/ama-fashion/").context["sizes"], ["S", "M", "L", "XL", "42"])

    def test_search_size_and_sale(self):
        self.assertEqual(self.found(""), ["Red Dress", "Black Shirt"])
        self.assertEqual(self.found("q=shirt"), ["Black Shirt"])
        self.assertEqual(self.found("size=M"), ["Red Dress"])
        self.assertEqual(self.found("sale"), ["Red Dress"])
        self.assertEqual(self.found("q=coat"), [])  # Hidden items stay hidden.
        self.assertContains(self.client.get("/ama-fashion/"), "25% off")
