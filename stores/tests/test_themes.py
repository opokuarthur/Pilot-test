from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from catalog.samples import SHOPS
from catalog.tests.helpers import CatalogTestCase, make_item, make_store
from config.tests.test_sites import ADDRESSES
from stores.models import Store
from stores.themes import THEMES


class ThemePageTests(TestCase):
    def test_every_theme_has_a_working_sample_shop(self):
        self.assertEqual(set(SHOPS), set(THEMES))
        for theme in THEMES:
            self.assertContains(self.client.get("/shops/"), f"/themes/{theme}/")
            self.assertContains(self.client.get(f"/themes/{theme}/"), "Use this theme")
            shop = self.client.get(f"/themes/{theme}/shop/")
            self.assertContains(shop, f'class="shop {theme}"')
            self.assertEqual(shop["X-Frame-Options"], "SAMEORIGIN")
            for item in SHOPS[theme]["items"]:
                self.assertContains(self.client.get(f"/themes/{theme}/shop/{item[0]}/"), item[1])

    def test_sample_shops_filter_and_take_no_orders(self):
        shop = self.client.get("/themes/osu/shop/", {"q": "suit"})
        self.assertContains(shop, "Checked Three-Piece Suit")
        self.assertNotContains(shop, "Olive Chinos")
        self.assertNotContains(self.client.get("/themes/osu/shop/", {"size": "30"}), "Olive Chinos")  # Sold out.
        self.assertContains(self.client.get("/themes/osu/shop/suit/"), 'action="#sample"')

    def test_unknown_themes_and_items_are_not_found(self):
        for path in ["nope/", "nope/shop/", "osu/shop/nope/", "nope/use/"]:
            self.assertEqual(self.client.get(f"/themes/{path}").status_code, 404, path)

    def test_open_on_both_sites(self):
        for site in ["vendor", "customer"]:
            with override_settings(SITE=site, **ADDRESSES):
                page = self.client.get("/themes/adum/")
                self.assertContains(page, 'href="https://sell.example.com/themes/adum/use/"')
                self.assertEqual(self.client.get("/themes/adum/shop/").status_code, 200)


class ChooseThemeTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.other = make_store("Kofi Fashion", "kofi@example.com")
        make_item(self.store)

    def test_vendor_changes_only_their_own_shop(self):
        self.client.post("/dashboard/theme/", {"theme": "labone"})

        self.store.refresh_from_db()
        self.other.refresh_from_db()
        self.assertEqual((self.store.theme, self.other.theme), ("labone", ""))
        self.assertContains(self.client.get(self.store.get_absolute_url()), 'class="shop labone"')

    def test_made_up_theme_is_refused(self):
        self.assertEqual(self.client.post("/dashboard/theme/", {"theme": "x"}).status_code, 404)
        self.store.refresh_from_db()
        self.assertEqual(self.store.theme, "")

    def test_trying_a_theme_on_saves_nothing(self):
        page = self.client.get(self.store.get_absolute_url(), {"look": "adum"})
        self.assertContains(page, 'class="shop adum"')
        page = self.client.get(self.store.get_absolute_url(), {"look": '"><script>'})
        self.assertContains(page, 'class="shop osu"')
        self.store.refresh_from_db()
        self.assertEqual(self.store.theme, "")

    def test_use_link_never_changes_a_shop_by_itself(self):
        self.assertRedirects(self.client.get("/themes/adum/use/"), "/dashboard/theme/#adum")
        self.store.refresh_from_db()
        self.assertEqual(self.store.theme, "")

    def test_theme_picked_before_signing_up_is_kept(self):
        self.client.logout()
        self.assertRedirects(self.client.get("/themes/adum/use/"), "/signup/")
        password = "a-long-pass-93"
        self.client.post("/signup/", {"email": "new@example.com", "password1": password, "password2": password})
        self.client.post("/dashboard/new-store/", {"name": "New Shop", "whatsapp": "0245550199"})

        owner = get_user_model().objects.get(email="new@example.com")
        self.assertEqual(Store.objects.get(owner=owner).theme, "adum")

    def test_own_words_on_the_cover(self):
        self.store.headline = "Weekend <b>sale</b>"
        self.store.save()
        self.assertContains(self.client.get(self.store.get_absolute_url()), "Weekend &lt;b&gt;sale&lt;/b&gt;")
