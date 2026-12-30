from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from catalog.tests.helpers import make_item
from config.addresses import full_address
from offers.tests.test_offers import ask
from orders.tests.helpers import order
from stores.models import Store
from stores.socials import clean_handle

from .test_store import make_store


class HandleTests(SimpleTestCase):
    def test_names_and_pasted_links_are_saved_as_a_name(self):
        for app, typed, saved in [
            ("instagram", " @ama.fashion ", "ama.fashion"),
            ("instagram", "https://www.instagram.com/ama.fashion/?igsh=abc", "ama.fashion"),
            ("tiktok", "tiktok.com/@ama_fashion", "ama_fashion"),
            ("snapchat", "https://www.snapchat.com/add/ama-gh?share_id=1", "ama-gh"),
            ("facebook", "https://m.facebook.com/profile.php?id=1000123", "1000123"),
            ("x", "https://twitter.com/ama", "ama"),
            ("instagram", "https://ig.me/m/ama.fashion", "ama.fashion"),
            ("facebook", "https://m.me/ama.gh?ref=1", "ama.gh"),
        ]:
            with self.subTest(typed=typed):
                self.assertEqual(clean_handle(app, typed), saved)

    def test_other_sites_and_code_are_refused(self):
        for typed in [
            "https://evil.example/ama", "https://instagram.com.evil.example/ama", "https://instagram.com@evil.example/a",
            "javascript:alert(1)", "http://[", "ama fashion", '"><b>', "https://www.instagram.com/p/abc", "instagram.com/",
        ]:  # fmt: skip
            with self.subTest(typed=typed), self.assertRaises(ValidationError):
                clean_handle("instagram", typed)


class SocialsTests(TestCase):
    def setUp(self):
        self.store = make_store()
        self.client.force_login(self.store.owner)

    def save(self, **changes):
        return self.client.post(reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", **changes})

    def shop(self):
        return self.client.get(reverse("shop_page", args=[self.store.slug]))

    def test_can_be_added_when_creating_a_shop(self):
        self.client.force_login(make_store("Other", email="new@example.com").owner)
        Store.objects.filter(owner__email="new@example.com").delete()
        self.client.post(reverse("store_create"), {
            "name": "Kofi Wear", "whatsapp": "0555550143", "tiktok": "@kofi", "most_active": ["tiktok", "whatsapp"],
        })  # fmt: skip

        store = Store.objects.get(name="Kofi Wear")
        self.assertEqual((store.tiktok, store.most_active), ("kofi", ["tiktok", "whatsapp"]))

    def test_customers_see_them_with_the_most_active_first(self):
        self.save(instagram="@ama.fashion", tiktok="ama_tok", most_active=["tiktok"])
        page = self.shop()

        self.assertContains(page, 'href="https://www.instagram.com/ama.fashion/"')
        self.assertContains(page, "Most active here", count=1)
        self.assertLess(page.content.index(b"ama_tok"), page.content.index(b"ama.fashion/"))

    def test_customers_choose_where_to_message(self):
        item = make_item(self.store)
        self.save(instagram="ama.fashion", facebook="amagh", snapchat="amasnap", most_active=["instagram"])
        placed = order(item)
        links = ["https://ig.me/m/ama.fashion", "https://m.me/amagh", "https://www.snapchat.com/add/amasnap", "https://wa.me/233555550142"]
        for url in ["/ama-fashion/", item.get_absolute_url(), placed.get_absolute_url(), ask(item).get_absolute_url()]:
            with self.subTest(url):
                page = self.client.get(url)
                for link in links:
                    self.assertContains(page, link)
                self.assertLess(page.content.index(b"ig.me"), page.content.index(b"wa.me"))
        page = self.client.get(placed.get_absolute_url())
        self.assertContains(page, "Tell them on Instagram")
        self.assertContains(page, "Copy the message")

    def test_whatsapp_is_not_needed(self):
        self.save(whatsapp="", tiktok="ama")
        self.store.refresh_from_db()
        self.assertEqual((self.store.whatsapp, self.store.tiktok), ("", "ama"))
        item = make_item(self.store)
        for url in ["/ama-fashion/", item.get_absolute_url(), order(item).get_absolute_url(), ask(item).get_absolute_url()]:
            page = self.client.get(url)
            self.assertContains(page, "https://www.tiktok.com/@ama")
            self.assertNotContains(page, "wa.me")

    def test_there_must_be_one_way_to_reach_them(self):
        self.assertContains(self.save(whatsapp=""), "Add at least one")
        self.assertContains(self.save(whatsapp="", x="ama", most_active=["whatsapp"]), "Add your number too")

    def test_ticking_an_app_without_a_name_is_refused(self):
        self.assertContains(self.save(most_active=["snapchat"]), "Add your Snapchat name too.")

    def test_accounts_and_ticks_can_be_removed(self):
        self.save(instagram="ama", most_active=["instagram"])
        self.save()

        self.store.refresh_from_db()
        self.assertEqual((self.store.instagram, self.store.most_active), ("", []))

    def test_most_active_app_comes_first_when_sharing(self):
        self.save(snapchat="ama", most_active=["snapchat"])
        guides = self.client.get(reverse("item_share", args=[make_item(self.store).pk])).context["guides"]

        self.assertEqual([guide["app"].value for guide in guides if guide["open"]], ["snapchat"])
        self.assertEqual(guides[0]["app"].value, "snapchat")

    def test_whatsapp_button_carries_the_full_link(self):
        page = self.client.get(reverse("item_share", args=[make_item(self.store).pk]))

        self.assertContains(page, "https://wa.me/?text=")
        self.assertContains(page, "http%3A//testserver/ama-fashion/")


class AddressTests(SimpleTestCase):
    def test_links_always_start_with_https(self):
        for given, wanted in [("shop.example.com/", "https://shop.example.com"), ("http://localhost:8001", "http://localhost:8001"), ("", "")]:  # fmt: skip
            self.assertEqual(full_address(given), wanted)
