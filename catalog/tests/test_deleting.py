import uuid

from django.urls import reverse

from catalog.models import Item, LinkTap
from catalog.services import delete_item
from offers.models import PriceRequest
from offers.services import CannotAnswer
from offers.services import ask as services_ask
from offers.tests.test_offers import ask
from orders import reports
from orders.periods import period
from orders.models import Order
from orders.services import CannotOrder, cancel_order, move_order
from orders.tests.helpers import order
from stores.tests.test_store import make_store

from .helpers import CatalogTestCase, make_item


class DeleteItemTests(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store, stock=5)
        self.url = reverse("item_delete", args=[self.item.pk])

    def test_asks_first(self):
        self.assertContains(self.client.get(reverse("items")), self.url)
        self.assertContains(self.client.get(self.url), "You can't undo this")
        self.assertTrue(Item.objects.exists())

    def test_unused_item_is_really_erased(self):
        photo = self.item.photo
        with self.captureOnCommitCallbacks(execute=True):
            self.assertRedirects(self.client.post(self.url), reverse("items"))

        self.assertFalse(Item.everything.exists())
        self.assertFalse(photo.storage.exists(photo.name))

    def test_another_vendors_item_cannot_be_deleted(self):
        theirs = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        url = reverse("item_delete", args=[theirs.pk])

        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(url).status_code, 404)
        self.assertTrue(Item.objects.filter(pk=theirs.pk).exists())

    def test_sold_item_disappears_but_its_sales_stay(self):
        placed = order(self.item)
        move_order(self.store, placed.number, Order.Status.NEW)
        LinkTap.add(self.item, "tiktok")
        photo = self.item.photo
        before = [reports.totals(self.store, period("all")), reports.by_app(self.store, period("all"))]
        page = self.item.get_absolute_url()
        self.assertContains(self.client.get(self.url), "Your past orders, sales and profit stay the same")
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(self.url)

        self.assertEqual([reports.totals(self.store, period("all")), reports.by_app(self.store, period("all"))], before)
        self.assertEqual(reports.by_item(self.store, period("all"))[0]["item"], self.item)
        self.assertTrue(photo.storage.exists(photo.name))
        self.assertContains(self.client.get(reverse("order_detail", args=[placed.number])), photo.url)
        self.assertEqual(self.client.get(page).status_code, 404)
        for each in [self.store.get_absolute_url(), reverse("items")]:
            self.assertNotContains(self.client.get(each), page)
        for name in ["item_edit", "item_share", "item_delete"]:
            self.assertEqual(self.client.get(reverse(name, args=[self.item.pk])).status_code, 404)
        self.assertTrue(cancel_order(self.store, placed.number))

        # The same name can be used again, and the old link doesn't open the new item.
        self.assertEqual(make_item(self.store).slug, "black-shirt-2")

    def test_price_requests_are_closed(self):
        offer = ask(self.item)
        self.assertContains(self.client.get(self.url), "1 customer is waiting")
        self.client.post(self.url)

        offer.refresh_from_db()
        self.assertEqual(offer.status, PriceRequest.Status.DECLINED)
        self.assertContains(self.client.get(offer.get_absolute_url()), "This is no longer available")
        self.assertEqual(self.client.get(reverse("offers")).status_code, 200)

    def test_customer_who_is_a_moment_too_late_gets_a_message(self):
        """They had the page open when the vendor deleted the item."""
        for used in [False, True]:
            item = make_item(self.store, "Late")
            size = item.sizes.get()
            if used:
                order(item)
            delete_item(self.store, item.pk)
            with self.assertRaises(CannotOrder):
                order(item, size_id=size.pk)
            with self.assertRaises(CannotAnswer):
                services_ask(item=item, size=size, form_key=uuid.uuid4(), phone="+233555550190")
