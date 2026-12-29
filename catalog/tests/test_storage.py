from django.core.files.storage import default_storage
from django.test import TestCase, override_settings
from django.urls import reverse

from catalog.models import StoredPhoto
from stores.tests.test_store import make_store

from .helpers import STORAGES, item_data, make_item, make_photo


@override_settings(STORAGES={**STORAGES, "default": {"BACKEND": "catalog.storage.DatabaseStorage"}})
class DatabaseStorageTests(TestCase):
    def setUp(self):
        self.store = make_store()

    def test_photo_is_saved_and_shown(self):
        item = make_item(self.store)

        response = self.client.get(item.photo.url)
        self.assertEqual(response.content, make_photo().read())
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertEqual((item.photo.width, item.photo.height), (40, 50))

    def test_unknown_photo_gives_a_404(self):
        self.assertEqual(self.client.get("/photo/items/nothing.jpg").status_code, 404)

    def test_new_photo_replaces_the_old_one(self):
        self.client.force_login(self.store.owner)
        self.client.post(reverse("item_add"), item_data(photo=make_photo()))
        item = self.store.items.get()
        old = item.photo.name
        with self.captureOnCommitCallbacks(execute=True):
            data = item_data(photo=make_photo(), is_published="on")
            self.client.post(reverse("item_edit", args=[item.pk]), data)

        self.assertFalse(default_storage.exists(old))
        self.assertEqual(StoredPhoto.objects.count(), 1)
