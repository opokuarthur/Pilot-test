import csv
import io
from unittest import mock

from django.core.management import call_command
from django.test import TestCase, override_settings

from accounts.models import User
from early.models import EarlySeller

ANSWERS = {
    "name": "Ama Owusu", "shop_name": "Ama's Closet", "whatsapp": "055 555 0142", "sells": ["clothes", "bags"],
    "apps": ["whatsapp", "instagram"], "page": "instagram.com/amascloset", "town": "Madina", "hardest": "Too many DMs",
}  # fmt: skip


class JoinTests(TestCase):
    def join(self, **changes):
        return self.client.post("/join/", {**ANSWERS, **changes})

    def test_a_seller_joins(self):
        self.assertContains(self.client.get("/join/"), "Questions sellers ask")
        self.assertRedirects(self.join(), "/join/done/")
        saved = EarlySeller.objects.get()
        self.assertEqual((saved.whatsapp, saved.sells, saved.sells_names), ("+233555550142", ["clothes", "bags"], "Clothes, Bags"))

    def test_only_the_first_five_answers_are_needed(self):
        self.join(page="", town="", hardest="")
        self.assertEqual(EarlySeller.objects.count(), 1)
        for field in ["name", "shop_name", "whatsapp", "sells", "apps"]:
            self.assertContains(self.join(**{field: ""}), "marked below")
        self.assertContains(self.join(whatsapp="12345"), "Enter a phone number")
        self.assertEqual(EarlySeller.objects.count(), 1)

    def test_something_else_asks_what_it_is(self):
        self.assertContains(self.join(sells=["bags", "other"]), "Type what you sell.")
        self.join(sells=["bags", "other"], sells_other="Candles")
        self.assertEqual(EarlySeller.objects.get().sells_names, "Bags, Something else: Candles")
        self.join(sells=["bags"], sells_other="Candles")  # Typed, then unticked.
        self.assertEqual(EarlySeller.objects.first().sells_names, "Bags")

    def test_a_double_tap_is_saved_once_but_new_answers_never_replace_old_ones(self):
        self.join()
        self.join()
        self.assertEqual(EarlySeller.objects.count(), 1)
        self.join(name="Someone else")
        self.assertEqual(EarlySeller.objects.count(), 2)
        self.assertTrue(EarlySeller.objects.filter(name="Ama Owusu").exists())

    def test_programs_are_ignored(self):
        self.assertRedirects(self.join(website="http://spam.example"), "/join/done/")
        self.assertFalse(EarlySeller.objects.exists())

    def test_too_many_from_one_connection(self):
        with mock.patch("early.views.allow", return_value=False), mock.patch("early.views.visitor_ip", return_value="1.2.3.4"):
            self.assertContains(self.join(), "Too many people", status_code=429)
        self.assertFalse(EarlySeller.objects.exists())

    def test_only_real_web_addresses_can_be_tapped(self):
        for page, link in [
            ("instagram.com/ama", "https://instagram.com/ama"), ("https://x.com/a", "https://x.com/a"), ("@ama.closet", ""),
            ("javascript:alert(1.0)", ""), ("amascloset", ""), ("data:text/html,a.b", ""), ("ama closet.com", ""),
        ]:  # fmt: skip
            self.assertEqual(EarlySeller(page=page).page_link, link, page)


class OwnerTests(TestCase):
    def setUp(self):
        self.client.post("/join/", {**ANSWERS, "town": "=1+1", "hardest": "<script>bad()</script>"})

    def test_nobody_else_can_see_the_list(self):
        pages = ["/join/list/", "/join/list/download/"]
        for page in pages:
            self.assertRedirects(self.client.get(page), f"/login/?next={page}")
        self.client.force_login(User.objects.create_user("ama@example.com", "a-long-password"))
        for page in pages:
            self.assertEqual(self.client.get(page).status_code, 404)

    def test_the_owner_sees_and_downloads_it(self):
        self.client.force_login(User.objects.create_superuser("me@example.com", "a-long-password"))
        page = self.client.get("/join/list/")
        self.assertContains(page, "Ama&#x27;s Closet")
        self.assertContains(page, "https://wa.me/233555550142?text=")
        self.assertNotContains(page, "<script>bad")
        file = self.client.get("/join/list/download/").content.decode("utf-8-sig")
        row = list(csv.DictReader(io.StringIO(file)))[0]
        self.assertEqual((row["WhatsApp"], row["Where"], row["Sells on"]), ("055 555 0142", "'=1+1", "WhatsApp, Instagram"))

    def make(self, email="Boss@example.com", password="a-very-long-password"):
        out = io.StringIO()
        with override_settings(OWNER_EMAIL=email, OWNER_PASSWORD=password):
            call_command("make_owner", stdout=out)
        return out.getvalue()

    def test_the_owner_account_comes_from_the_settings(self):
        stranger = User.objects.create_user("boss@example.com", "strangers-password")
        self.assertIn("ready", self.make())
        owner = User.objects.get(email="boss@example.com")
        self.assertTrue(owner.is_superuser and owner.check_password("a-very-long-password"))
        self.assertEqual(owner.pk, stranger.pk)
        before = owner.password
        self.make()  # The next version going online doesn't log them out.
        self.assertEqual(User.objects.get(pk=owner.pk).password, before)

    def test_no_owner_without_a_strong_password(self):
        for email, password in [("", ""), ("boss@example.com", ""), ("", "a-very-long-password"), ("boss@example.com", "short")]:
            self.assertIn("No owner account", self.make(email, password))
        self.assertFalse(User.objects.filter(is_superuser=True).exists())
