from io import BytesIO

from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image

from catalog.models import Item

from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, item_data, make_item, make_photo


class PostItemTests(CatalogTestCase):
    def post(self, **changes):
        return self.client.post(reverse("item_add"), item_data(**{"photo": make_photo(), **changes}))

    def test_posting_gives_a_link_for_each_app(self):
        response = self.client.post(reverse("item_add"), item_data(photo=make_photo()), follow=True)

        for app in ["instagram", "snapchat", "whatsapp", "tiktok"]:
            self.assertContains(response, f"http://testserver/ama-fashion/black-shirt/?from={app}")
        self.assertEqual([(s.size, s.stock) for s in Item.objects.get().sizes.all()], [("M", 1), ("L", 2)])

    def test_photo_is_needed(self):
        self.assertContains(self.client.post(reverse("item_add"), item_data()), "Add a photo first.")

    def test_wrong_details_are_refused(self):
        wrong = [
            {"price": "0"},
            {"cost": "-1"},
            {"old_price": "150"},  # Lower than the price, so not a sale.
            {"stock": ["1", "-2"]},
            {"stock": ["1", "²"]},
            {"stock": ["1", "99999999999"]},
            {"size": ["M", "m"]},
            {"size": [], "stock": []},
            {"size": ["x" * 21, "L"]},
        ]
        for changes in wrong:
            with self.subTest(changes):
                self.assertEqual(self.post(**changes).status_code, 200)
        self.assertFalse(Item.objects.exists())

    def test_same_name_gets_its_own_link(self):
        self.post()
        self.post()

        self.assertEqual(set(Item.objects.values_list("slug", flat=True)), {"black-shirt", "black-shirt-2"})


class PhotoTests(CatalogTestCase):
    def upload(self, photo):
        self.client.post(reverse("item_add"), item_data(photo=photo))
        return Item.objects.first()

    def test_big_photo_is_shrunk_and_renamed(self):
        item = self.upload(make_photo((3000, 2000)))

        self.assertEqual((item.photo.width, item.photo.height), (1200, 800))
        self.assertNotIn("my-private-name", item.photo.name)

    def test_location_is_removed(self):
        exif = Image.Exif()
        exif[0x8825] = {1: "N", 2: (5.0, 36.0, 0.0)}  # 0x8825 is where phones keep GPS.
        photo = make_photo(exif=exif)
        self.assertTrue(Image.open(BytesIO(photo.read())).getexif())
        photo.seek(0)

        item = self.upload(photo)

        self.assertFalse(Image.open(item.photo).getexif())

    def test_sideways_phone_photo_is_turned(self):
        exif = Image.Exif()
        exif[0x0112] = 6  # "Rotate me"

        item = self.upload(make_photo((60, 40), exif=exif))

        self.assertEqual((item.photo.width, item.photo.height), (40, 60))

    def test_see_through_png_works(self):
        self.assertEqual(Image.open(self.upload(make_photo(kind="PNG", mode="RGBA")).photo).format, "JPEG")

    def test_files_that_are_not_photos_are_refused(self):
        page = b"<script>alert(1)</script>"
        for name in ["page.html", "photo.jpg", "photo.svg"]:
            self.assertIsNone(self.upload(SimpleUploadedFile(name, page, content_type="image/jpeg")))
        self.assertIsNone(self.upload(make_photo(kind="GIF")))


class EditItemTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store)
        self.url = reverse("item_edit", args=[self.item.pk])

    def test_edit_keeps_the_photo_and_link(self):
        photo = self.item.photo.name
        self.client.post(self.url, item_data(name="Black Shirt, new", is_published="on"))

        self.item.refresh_from_db()
        self.assertEqual((self.item.name, self.item.slug), ("Black Shirt, new", "black-shirt"))
        self.assertEqual(self.item.photo.name, photo)

    def test_sizes_are_updated_not_doubled(self):
        large = self.item.sizes.get(size="L").pk
        self.client.post(self.url, item_data(size=["L", "42"], stock=["7", "1"], is_published="on"))

        self.assertEqual([(s.size, s.stock) for s in self.item.sizes.all()], [("L", 7), ("42", 1)])
        self.assertEqual(self.item.sizes.get(size="L").pk, large)

    def test_a_sale_during_editing_is_not_lost(self):
        self.item.sizes.update(stock=5)
        # The page opened with 5 left. Then someone bought 2, and the vendor added 1.
        self.item.sizes.update(stock=3)
        self.client.post(self.url, item_data(size=["L"], stock=["6"], was=["5"], is_published="on"))

        self.assertEqual(self.item.sizes.get().stock, 4)

    def test_new_photo_replaces_the_old_file(self):
        old = self.item.photo.name
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(self.url, item_data(photo=make_photo(), is_published="on"))

        self.item.refresh_from_db()
        self.assertFalse(default_storage.exists(old))
        self.assertTrue(default_storage.exists(self.item.photo.name))

    def test_rejected_edit_keeps_the_old_file(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(self.url, item_data(photo=make_photo(), price="0"))

        self.assertContains(response, self.item.photo.url)
        self.assertTrue(default_storage.exists(self.item.photo.name))

    def test_list_does_not_ask_the_database_once_per_item(self):
        with self.assertNumQueries(9):
            self.client.get(reverse("items"))
        for number in range(5):
            make_item(self.store, f"Shirt {number}")
        with self.assertNumQueries(9):
            self.client.get(reverse("items"))


class ItemIsolationTests(CatalogTestCase):
    """One vendor must never open, change or see another vendor's items."""

    def test_another_vendors_item_gives_a_404(self):
        item = make_item(make_store("Kofi Wear", "kofi@example.com"), "Secret Jacket")

        for name in ["item_edit", "item_share"]:
            url = reverse(name, args=[item.pk])
            self.assertEqual(self.client.get(url).status_code, 404)
            self.assertEqual(self.client.post(url, item_data(name="Hacked")).status_code, 404)
        self.assertNotContains(self.client.get(reverse("items")), "Secret Jacket")
        item.refresh_from_db()
        self.assertEqual(item.name, "Secret Jacket")

    def test_new_item_goes_to_the_vendor_logged_in(self):
        other = make_store("Kofi Wear", "kofi@example.com")
        self.client.post(reverse("item_add"), item_data(photo=make_photo(), store=other.pk))

        self.assertEqual(Item.objects.get().store, self.store)
