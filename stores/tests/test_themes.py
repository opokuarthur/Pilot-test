from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from catalog.samples import SHOPS
from catalog.tests.helpers import CatalogTestCase, make_item, make_store
from config.tests.test_sites import ADDRESSES
from stores.models import Store
from stores.themes import THEMES


@override_settings(EXPLORE=True)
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
        self.client.post("/dashboard/new-store/", {"name": "New Shop", "sells": "clothes", "whatsapp": "0245550199"})

        owner = get_user_model().objects.get(email="new@example.com")
        self.assertEqual(Store.objects.get(owner=owner).theme, "adum")

    def test_own_words_on_the_cover(self):
        self.store.headline = "Weekend <b>sale</b>"
        self.store.save()
        self.assertContains(self.client.get(self.store.get_absolute_url()), "Weekend &lt;b&gt;sale&lt;/b&gt;")

    def test_trying_on_lasts_while_the_vendor_looks_around(self):
        shop, item = self.store.get_absolute_url(), self.store.items.get().get_absolute_url()
        self.client.get(shop, {"look": "labone"})
        self.assertContains(self.client.get(item), "trying on Labone")
        self.assertContains(self.client.get(item), 'class="shop labone"')
        self.assertNotContains(self.client.get(self.other.get_absolute_url()), "trying on")

        self.client.get(shop, {"look": ""})
        self.assertContains(self.client.get(item), 'class="shop osu"')

    def test_customers_cannot_change_the_look_with_a_link(self):
        self.client.logout()
        self.assertContains(self.client.get(self.store.get_absolute_url(), {"look": "adum"}), 'class="shop osu"')


class CustomiseTests(CatalogTestCase):
    url, preview = "/dashboard/theme/customise/", "/dashboard/theme/preview/"

    def test_saves_the_look(self):
        self.assertContains(self.client.get(self.url), self.preview)
        self.client.post(self.url, {"theme": "adum", "colour": "#1f3a5f", "headline": "Sale", "tagline": "Shoes"})

        self.store.refresh_from_db()
        look = (self.store.theme, self.store.colour, self.store.headline, self.store.tagline)
        self.assertEqual(look, ("adum", "#1f3a5f", "Sale", "Shoes"))

    def test_preview_shows_changes_without_saving(self):
        make_item(self.store)
        other = make_store("Kofi Fashion", "kofi@example.com")
        page = self.client.get(self.preview, {"theme": "labone", "colour": "#1f3a5f", "headline": "<b>Sale</b>"})

        self.assertContains(page, 'class="shop labone" style="--shop: #1f3a5f')
        self.assertContains(page, "&lt;b&gt;Sale&lt;/b&gt;")
        self.assertContains(page, " inert>")
        self.assertNotContains(page, other.name)
        self.assertEqual(page["X-Frame-Options"], "SAMEORIGIN")
        self.store.refresh_from_db()
        self.assertEqual((self.store.theme, self.store.headline, self.store.colour), ("", "", "#153d30"))

    def test_preview_ignores_settings_that_are_not_allowed(self):
        make_item(self.store)
        page = self.client.get(self.preview, {"theme": "x", "colour": "red;}", "name": "Hacked"})

        self.assertContains(page, 'class="shop osu" style="--shop: #153d30')
        self.assertNotContains(page, "Hacked")

    def test_preview_is_private(self):
        self.client.logout()
        self.assertEqual(self.client.get(self.preview).status_code, 302)


class SmallShopTests(CatalogTestCase):
    def test_search_and_filters_wait_until_there_is_enough_to_search(self):
        shop = self.store.get_absolute_url()
        for number in range(4):
            make_item(self.store, f"Shirt {number}", stock=3)
        self.assertNotContains(self.client.get(shop), 'type="search"')
        make_item(self.store, "Shirt 5", stock=3)
        self.assertContains(self.client.get(shop), 'type="search"')

    def test_thrift_shops_say_it_once(self):
        shop = self.store.get_absolute_url()
        make_item(self.store, "Shirt", stock=1)
        make_item(self.store, "Dress", stock=5)
        make_item(self.store, "Bag", stock=5)
        self.assertContains(self.client.get(shop), "Only 1 left")
        make_item(self.store, "Shoes", stock=1)
        make_item(self.store, "Hat", stock=1)
        page = self.client.get(shop)
        self.assertNotContains(page, "Only 1 left")
        self.assertContains(page, "Mostly one of each")
