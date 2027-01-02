from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from catalog.tests.helpers import make_item
from config.addresses import full_address
from offers.tests.test_offers import ask
from orders.tests.helpers import order
from stores.models import Store
from stores.phones import clean_whatsapp
from stores.socials import clean_handle

from .test_store import make_store


class HandleTests(SimpleTestCase):
    def test_pasted_links(self):
        for app, typed, saved in [
            ("instagram", "https://www.instagram.com/ama.fashion/?igsh=abc", "ama.fashion"),
            ("tiktok", "tiktok.com/@ama_fashion", "ama_fashion"),
            ("snapchat", "https://www.snapchat.com/add/ama-gh?share_id=1", "ama-gh"),
            ("facebook", "https://m.facebook.com/profile.php?id=1000123", "1000123"),
            ("x", "https://twitter.com/ama", "ama"),
            ("instagram", "https://ig.me/m/ama.fashion", "ama.fashion"),
            ("facebook", "https://m.me/ama.gh?ref=1", "ama.gh"),
            ("facebook", "https://web.facebook.com/people/Ama-Fashion/61550001234567/", "61550001234567"),
            ("facebook", "https://www.facebook.com/p/Ama-Fashion-61550001234567/", "61550001234567"),
            ("facebook", "https://www.facebook.com/share/1AbCdE/?mibextid=x", "share/1AbCdE"),
            ("snapchat", "https://www.snapchat.com/@ama-gh?share_id=1", "at/ama-gh"),
            ("snapchat", "https://snapchat.com/t/AbC12", "t/AbC12"),
            ("tiktok", "Shop with Ama https://vm.tiktok.com/ZMabc12/ now", "vm/ZMabc12"),
            ("tiktok", "https://www.tiktok.com/t/ZTabc/", "t/ZTabc"),
        ]:
            with self.subTest(typed=typed):
                self.assertEqual(clean_handle(app, typed), saved)

    def test_other_sites_and_code_are_refused(self):
        for typed in [
            "https://evil.example/ama", "https://instagram.com.evil.example/ama", "https://instagram.com@evil.example/a",
            "javascript:alert(1)", "http://[", "@ama.fashion", "ama.fashion", "ama fashion", '"><b>', "https://www.instagram.com/p/abc", "instagram.com/",
        ]:  # fmt: skip
            with self.subTest(typed=typed), self.assertRaises(ValidationError):
                clean_handle("instagram", typed)

    def test_links_to_a_post_are_refused(self):
        for app, typed in [
            ("facebook", "https://www.facebook.com/share/p/1AbC/"), ("facebook", "https://facebook.com/groups/123456"),
            ("tiktok", "https://vm.tiktok.com/"), ("instagram", "https://instagram.com/reel/abc"), ("x", "evil/abc"),
        ]:  # fmt: skip
            with self.subTest(typed=typed), self.assertRaises(ValidationError):
                clean_handle(app, typed)

    def test_whatsapp_links(self):
        for typed in ["0555550142", "https://wa.me/233555550142?text=Hi%201", "https://api.whatsapp.com/send?phone=%2B233555550142"]:
            with self.subTest(typed=typed):
                self.assertEqual(clean_whatsapp(typed), "+233555550142")
        for typed in ["https://wa.me/message/ABC123", "https://evil.example/233555550142", "http://["]:
            with self.subTest(typed=typed), self.assertRaises(ValidationError):
                clean_whatsapp(typed)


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
            "name": "Kofi Wear", "sells": "shoes", "whatsapp": "0555550143", "tiktok": "tiktok.com/@kofi", "most_active": ["tiktok", "whatsapp"],
        })  # fmt: skip

        store = Store.objects.get(name="Kofi Wear")
        self.assertEqual((store.tiktok, store.most_active), ("kofi", ["tiktok", "whatsapp"]))

    def test_customers_see_them_with_the_most_active_first(self):
        self.save(instagram="instagram.com/ama.fashion", tiktok="tiktok.com/@ama_tok", most_active=["tiktok"])
        page = self.shop()

        self.assertContains(page, 'href="https://www.instagram.com/ama.fashion/"')
        self.assertContains(page, "Most active here", count=1)
        self.assertLess(page.content.index(b"ama_tok"), page.content.index(b"ama.fashion/"))

    def test_a_username_is_not_enough(self):
        self.assertContains(self.save(instagram="@ama.fashion"), "Paste the link to your Instagram page, not your username.")
        self.store.refresh_from_db()
        self.assertEqual(self.store.instagram, "")

    def test_a_short_link_works_and_survives_saving_again(self):
        link = "https://www.facebook.com/share/1AbCdE/"
        for _ in range(2):
            self.save(facebook=link, most_active=["facebook"])
            self.store.refresh_from_db()
            self.assertEqual(self.store.facebook, "share/1AbCdE")
            self.assertContains(self.client.get(reverse("store_edit")), f'value="{link}"')
        page = self.shop()
        self.assertContains(page, f'href="{link}"')

    def test_customers_choose_where_to_message(self):
        item = make_item(self.store)
        self.save(instagram="instagram.com/ama.fashion", facebook="facebook.com/amagh", snapchat="snapchat.com/add/amasnap", most_active=["instagram"])
        placed = order(item)
        links = ["https://www.instagram.com/ama.fashion/", "https://www.facebook.com/amagh", "https://www.snapchat.com/add/amasnap", "https://wa.me/233555550142"]
        for url in ["/ama-fashion/", item.get_absolute_url(), placed.get_absolute_url(), ask(item).get_absolute_url()]:
            with self.subTest(url):
                page = self.client.get(url)
                for link in links:
                    self.assertContains(page, link)
                self.assertLess(page.content.index(b"instagram.com"), page.content.index(b"wa.me"))
        form = self.client.get(reverse("store_edit"))
        self.assertContains(form, 'value="https://www.instagram.com/ama.fashion/"')  # So saving again works.
        page = self.client.get(placed.get_absolute_url())
        self.assertContains(page, "Tell them on Instagram")
        self.assertContains(page, "Copy the message")

    def test_whatsapp_is_not_needed(self):
        self.save(whatsapp="", tiktok="tiktok.com/@ama")
        self.store.refresh_from_db()
        self.assertEqual((self.store.whatsapp, self.store.tiktok), ("", "ama"))
        item = make_item(self.store)
        for url in ["/ama-fashion/", item.get_absolute_url(), order(item).get_absolute_url(), ask(item).get_absolute_url()]:
            page = self.client.get(url)
            self.assertContains(page, "https://www.tiktok.com/@ama")
            self.assertNotContains(page, "wa.me")

    def test_there_must_be_one_way_to_reach_them(self):
        self.assertContains(self.save(whatsapp=""), "Add at least one")
        self.assertContains(self.save(whatsapp="", x="x.com/ama", most_active=["whatsapp"]), "Add your number too")

    def test_ticking_an_app_without_a_name_is_refused(self):
        self.assertContains(self.save(most_active=["snapchat"]), "Paste your Snapchat link too.")

    def test_accounts_and_ticks_can_be_removed(self):
        self.save(instagram="instagram.com/ama", most_active=["instagram"])
        self.save()

        self.store.refresh_from_db()
        self.assertEqual((self.store.instagram, self.store.most_active), ("", []))

    def test_most_active_app_comes_first_when_sharing(self):
        self.save(snapchat="snapchat.com/add/ama", most_active=["snapchat"])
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
