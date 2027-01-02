from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image

from catalog.models import Item
from stores.tests.test_store import make_store

# Tests keep photos in memory, so they never touch your real media folder.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


def make_photo(size=(40, 50), kind="JPEG", mode="RGB", **options):
    data = BytesIO()
    Image.new(mode, size).save(data, kind, **options)
    return SimpleUploadedFile(f"my-private-name.{kind.lower()}", data.getvalue())


def make_item(store, name="Black Shirt", stock=2, **fields):
    item = Item.objects.create(store=store, name=name, photo=make_photo(), **{"price": 200, "cost": 117, **fields})
    item.sizes.create(size="L", stock=stock)
    return item


def item_data(**changes):
    return {"name": "Black Shirt", "category": "clothes", "price": "200", "cost": "117", "size": ["M", "L"], "stock": ["1", "2"], **changes}


@override_settings(STORAGES=STORAGES)
class CatalogTestCase(TestCase):
    def setUp(self):
        self.store = make_store()
        self.client.force_login(self.store.owner)
