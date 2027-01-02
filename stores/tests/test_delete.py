from django.core.files.base import ContentFile
from django.urls import reverse

from catalog.models import Item
from catalog.photos import prepare_photo
from catalog.tests.helpers import make_item, make_photo
from offers.models import PriceRequest
from offers.tests.test_offers import ask
from orders.models import Customer, Order
from orders.tests.helpers import OrderTestCase, order
from stores.models import Store

from .test_store import make_store

PASSWORD = "a-long-password"  # What make_store gives every owner.


class DeleteShopTests(OrderTestCase):
    url = "/dashboard/store/delete/"

    def test_it_erases_the_shop_and_everything_in_it(self):
        order(self.item)
        ask(self.item)
        hidden = make_item(self.store, "Old Shirt")
        order(hidden)
        self.client.post(reverse("item_delete", args=[hidden.pk]))  # Kept out of sight, because it was ordered.
        self.store.logo.save("logo.jpg", ContentFile(prepare_photo(make_photo()).read()))
        photos = [(p.storage, p.name) for p in (self.item.photo, hidden.photo, self.store.logo)]
        address = self.store.get_absolute_url()

        with self.captureOnCommitCallbacks(execute=True):
            page = self.client.post(self.url, {"typed": self.store.name, "password": PASSWORD}, follow=True)

        self.assertRedirects(page, "/dashboard/new-store/")
        self.assertContains(page, "is deleted")
        for model in [Store.objects, Item.everything, Order.objects, Customer.objects, PriceRequest.objects]:
            self.assertFalse(model.exists(), model.model)
        for storage, name in photos:
            self.assertFalse(storage.exists(name), name)
        self.assertEqual(self.client.get(address).status_code, 404)

    def test_opening_the_page_or_a_wrong_name_deletes_nothing(self):
        self.assertContains(self.client.get(self.url), self.store.name)
        for typed in ["", "Somebody Else"]:
            self.assertContains(self.client.post(self.url, {"typed": typed, "password": PASSWORD}), "Nothing was deleted")
        self.assertTrue(Store.objects.filter(pk=self.store.pk).exists())

    def test_the_name_alone_is_not_enough(self):
        """Anyone holding an unlocked phone can read the shop's name."""
        for password in ["", "wrong"]:
            self.client.post(self.url, {"typed": self.store.name, "password": password})
        self.assertTrue(Store.objects.filter(pk=self.store.pk).exists())

    def test_a_phone_may_type_a_curly_apostrophe(self):
        Store.objects.filter(pk=self.store.pk).update(name="Ama's Wear")
        self.client.post(self.url, {"typed": "ama’s  wear ", "password": PASSWORD})
        self.assertFalse(Store.objects.filter(pk=self.store.pk).exists())

    def test_other_shops_are_untouched(self):
        theirs = make_store("Kofi Wear", "kofi@example.com")
        order(make_item(theirs, "Jacket"))
        self.client.post(self.url, {"typed": theirs.name, "password": PASSWORD})
        self.assertEqual(Store.objects.count(), 2)
        self.client.post(self.url, {"typed": self.store.name, "password": PASSWORD})
        self.assertEqual(list(Store.objects.all()), [theirs])
        self.assertEqual((theirs.items.count(), theirs.orders.count()), (1, 1))

    def test_the_owner_can_open_another_shop(self):
        self.client.post(self.url, {"typed": self.store.name, "password": PASSWORD})
        self.client.post("/dashboard/new-store/", {"name": "New Name", "sells": "clothes", "whatsapp": "0555550142"})
        self.assertEqual(Store.objects.get().slug, "new-name")
