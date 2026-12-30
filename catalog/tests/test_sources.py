import time

from django.test import override_settings

from catalog.models import LinkTap
from config.tests.test_sites import ADDRESSES
from orders.models import Order
from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, make_item

INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Mobile/15E148 Instagram 350.0"


class SourceTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store, stock=9)
        self.other = make_item(self.store, "White Shirt")
        self.shop, self.page = self.store.get_absolute_url(), self.item.get_absolute_url()
        self.client.logout()

    def app(self, url=None, **headers):
        return self.client.get(url or f"{self.page}?from=shop", headers=headers).context["app"]

    def views(self):
        return dict(LinkTap.objects.values_list("app", "count"))

    def test_order_after_browsing_from_a_bio_counts_for_that_app(self):
        self.client.get(f"{self.shop}?from=instagram")
        self.client.get(f"{self.shop}?q=shirt")
        self.client.get(f"{self.other.get_absolute_url()}?from=shop")
        app = self.app()
        size = self.item.sizes.get()
        checkout = f"{self.page}order/?size={size.pk}&from={app}"
        form = self.client.get(checkout).context["form"]
        details = {"name": "Efua Test", "phone": "0555550190", "address": "Near the school", "payment": "cash",
                   "quantity": 1, "price_shown": "200", "form_key": form["form_key"].value()}  # fmt: skip
        self.client.post(checkout, details)

        self.assertEqual(Order.objects.get().app, "instagram")
        self.assertEqual(set(LinkTap.objects.values_list("app", flat=True)), {"instagram"})

    def test_newest_app_wins_and_plain_visits_do_not_erase_it(self):
        self.app(f"{self.page}?from=instagram")
        self.assertEqual(self.app(f"{self.page}?from=tiktok"), "tiktok")
        self.assertEqual(self.app(self.page), "tiktok")

    def test_forgotten_after_seven_days(self):
        self.app(f"{self.page}?from=instagram")
        session = self.client.session
        session["sources"] = {str(self.store.pk): ["instagram", int(time.time()) - 8 * 86400]}
        session.save()

        self.assertEqual(self.app(), "shop")

    def test_one_shop_never_learns_from_another(self):
        kofi = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        self.app(f"{self.page}?from=instagram")

        self.assertEqual(self.app(f"{kofi.get_absolute_url()}?from=shop"), "shop")

    def test_links_without_a_name_are_recognised(self):
        self.assertEqual(self.app(self.page, user_agent=INSTAGRAM), "instagram")
        for referer, app in [
            ("https://l.facebook.com/", "facebook"),
            ("https://t.co/abc", "x"),
            ("https://notinstagram.com/", "other"),
            ("https://[bad", "other"),
        ]:
            self.client.logout()
            self.client.cookies.clear()
            self.assertEqual(self.app(self.page, referer=referer), app, referer)

    def test_previews_drawn_by_apps_are_not_visitors(self):
        self.client.get(f"{self.page}?from=whatsapp", headers={"user-agent": "WhatsApp/2.24"})

        self.assertEqual(self.views(), {})
        self.assertNotIn("sessionid", self.client.cookies)


@override_settings(SITE="customer", **ADDRESSES)
class VendorVisitTests(CatalogTestCase):
    """On the customer site nobody is logged in, not even the vendor."""

    def setUp(self):
        super().setUp()
        self.item = make_item(self.store)
        self.client.logout()

    def test_vendor_is_not_counted_after_viewing_their_shop(self):
        shop = self.store.get_absolute_url()
        self.assertRedirects(self.client.get(f"{shop}?look=adum&from=preview"), f"{shop}?look=adum")
        self.client.get(f"{self.item.get_absolute_url()}?from=instagram")
        self.assertFalse(LinkTap.objects.exists())

        # They still count as a customer in someone else's shop.
        kofi = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        self.client.get(f"{kofi.get_absolute_url()}?from=instagram")
        self.assertEqual(LinkTap.objects.get().item, kofi)

    def test_address_is_clean_after_a_preview(self):
        page = self.item.get_absolute_url()
        self.assertRedirects(self.client.get(f"{page}?from=preview"), page)


class BioLinkTests(CatalogTestCase):
    def test_vendor_gets_a_shop_link_for_each_app_they_use(self):
        self.assertContains(self.client.get("/dashboard/"), "/ama-fashion/?from=tiktok")
        self.store.instagram = "ama.fashion"
        self.store.save()
        page = self.client.get("/dashboard/")
        self.assertContains(page, "http://testserver/ama-fashion/?from=instagram")
        self.assertNotContains(page, "?from=tiktok")
        share = self.client.get(f"/dashboard/items/{make_item(self.store).pk}/share/")
        self.assertContains(share, "http://testserver/ama-fashion/?from=instagram")
