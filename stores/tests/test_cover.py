from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse

from catalog.tests.helpers import STORAGES, make_item, make_photo
from stores.models import Store

from .test_store import make_store


@override_settings(STORAGES=STORAGES)
class CoverPhotoTests(TestCase):
    def setUp(self):
        self.store = make_store()
        self.client.force_login(self.store.owner)

    def save(self, **changes):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", **changes}
            )
        self.store.refresh_from_db()
        return response

    def test_add_replace_and_remove(self):
        self.save(cover=make_photo())
        first = self.store.cover.name
        self.assertRegex(first, r"^covers/[0-9a-f]{32}\.jpg$")

        self.save()  # Saving other details keeps the photo.
        self.assertEqual(self.store.cover.name, first)

        self.save(cover=make_photo())
        second = self.store.cover.name
        self.assertNotEqual(second, first)
        self.assertFalse(self.store.cover.storage.exists(first))

        self.save(remove_cover="on")
        self.assertFalse(self.store.cover)
        self.assertFalse(Store._meta.get_field("cover").storage.exists(second))

    def test_a_file_that_is_not_a_photo_is_refused(self):
        self.save(cover=make_photo())
        kept = self.store.cover.name

        response = self.save(cover=SimpleUploadedFile("photo.jpg", b"<script>alert(1)</script>"))

        self.assertContains(response, "read this photo")
        self.assertEqual(self.store.cover.name, kept)
        self.assertTrue(self.store.cover.storage.exists(kept))

    def test_shop_shows_the_cover_or_else_the_newest_item(self):
        make_item(self.store, "Hidden", is_published=False)
        shop = reverse("shop_page", args=[self.store.slug])
        self.assertFalse(self.client.get(shop).context["cover_url"])

        item = make_item(self.store)
        self.assertEqual(self.client.get(shop).context["cover_url"], f"http://testserver{item.photo.url}")

        self.save(cover=make_photo())
        self.assertEqual(self.client.get(shop).context["cover_url"], f"http://testserver{self.store.cover.url}")
