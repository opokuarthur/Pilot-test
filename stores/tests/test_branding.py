from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from catalog.tests.helpers import STORAGES, make_photo
from stores.colours import contrast, text_on

from .test_store import make_store


class ColourTests(SimpleTestCase):
    def test_words_are_readable_on_any_colour(self):
        steps = ["00", "33", "66", "80", "99", "cc", "ff"]
        for colour in (f"#{r}{g}{b}" for r in steps for g in steps for b in steps):
            self.assertGreaterEqual(contrast(colour, text_on(colour)), 4.5, colour)

    def test_dark_colours_get_white_and_pale_ones_black(self):
        self.assertEqual(text_on("#153D30"), "#ffffff")
        self.assertEqual(text_on("#e0b04a"), "#000000")


@override_settings(STORAGES=STORAGES)
class ShopBrandTests(TestCase):
    def setUp(self):
        self.store = make_store()
        self.shop = reverse("shop_page", args=[self.store.slug])
        self.client.force_login(self.store.owner)

    def save(self, **changes):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", **changes}
            )
        self.store.refresh_from_db()
        return response

    def test_the_shop_wears_its_own_colour(self):
        self.save(colour="#e0b04a")
        self.assertContains(self.client.get(self.shop), 'style="--shop: #e0b04a; --on-shop: #000000"')

        self.save()  # Saving without a colour keeps the old one.
        self.assertEqual(self.store.colour, "#e0b04a")

    def test_only_real_colours_are_saved(self):
        for bad in ["red", "#fff", "#12345g", '#123456"><script>', "#123456;color:red", "#123456\n}"]:
            response = self.save(colour=bad)
            self.assertEqual(response.status_code, 200, bad)
            self.assertEqual(self.store.colour, "#153d30", bad)

    def test_logo_replaces_the_name_and_can_be_removed(self):
        self.save(logo=make_photo(), cover=make_photo())
        logo, cover = self.store.logo, self.store.cover.name
        self.assertRegex(logo.name, r"^logos/[0-9a-f]{32}\.jpg$")
        self.assertContains(self.client.get(self.shop), f'<img src="{logo.url}" alt="Ama Fashion">')

        self.save(remove_logo="on")
        self.assertFalse(self.store.logo)
        self.assertFalse(logo.storage.exists(logo.name))
        self.assertEqual(self.store.cover.name, cover)  # The cover is left alone.
        self.assertTrue(logo.storage.exists(cover))

    def test_one_shop_never_changes_another(self):
        other = make_store("Kofi Wear", "kofi@example.com")
        self.save(colour="#1f3a5f")
        other.refresh_from_db()
        self.assertEqual(other.colour, "#153d30")
        self.assertNotContains(self.client.get(reverse("shop_page", args=[other.slug])), "#1f3a5f")
