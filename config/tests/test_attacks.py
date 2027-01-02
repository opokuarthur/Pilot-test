"""
Attacks one shop from another shop's account, and from no account, on every vendor page there is.

The pages come from the site's own list of addresses, so a new page is attacked too. If it needs
something in its address that isn't in TARGETS, the test fails until someone adds it.
"""

import uuid
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import Client, SimpleTestCase, TransactionTestCase, override_settings
from django.urls import URLPattern, get_resolver, reverse

from catalog.models import Item
from catalog.photos import prepare_photo
from catalog.tests.helpers import make_item, make_photo
from config.sites import CUSTOMER_PAGES, SHARED_PAGES
from offers.models import PriceRequest
from offers.tests.test_offers import ask
from orders.models import Customer, Order, OrderItem, OrderPayment
from orders.tests.helpers import OrderTestCase, order
from stores.forms import StoreCreateForm
from stores.models import RESERVED_SLUGS, DeliveryZone, Store
from stores.tests.test_store import make_store

# Anyone may open these without a shop.
OPEN = {
    "signup", "start", "login", "logout", "password_reset", "password_reset_done", "password_reset_confirm",
    "password_reset_complete", "theme_use", "email_confirm", "join", "join_done", "google_start", "google_back",
}  # fmt: skip
SECRET = "Zanzibar"  # In everything the other shop owns, so any leak shows.


def vendor_pages(patterns=None):
    for each in get_resolver().url_patterns if patterns is None else patterns:
        if not isinstance(each, URLPattern):
            if each.namespace != "admin":
                yield from vendor_pages(each.url_patterns)
        elif each.name and each.name not in CUSTOMER_PAGES | SHARED_PAGES | OPEN:
            yield each.name, list(each.pattern.converters)


@override_settings(CUSTOMER_URL="", VENDOR_URL="")
class OtherShopTests(OrderTestCase):
    def setUp(self):
        super().setUp()  # Logged in as Ama, who is the attacker here.
        self.theirs = make_store(f"{SECRET} Wear", "kofi@example.com")
        item = make_item(self.theirs, f"{SECRET} Jacket", stock=20)
        zone = self.theirs.zones.create(name=f"{SECRET} Town", fee=20)
        for number in range(3):  # Their last order's number is one that Ama doesn't have.
            placed = order(item, name=f"{SECRET} Buyer", zone=zone, address=SECRET, note=SECRET)
        offer = ask(item, name=f"{SECRET} Asker")
        order(self.item)
        Order.objects.filter(store=self.theirs).update(status="confirmed")
        self.targets = {
            "item_edit": item.pk, "item_delete": item.pk, "item_share": item.pk, "item_restock": item.pk,
            "order_add_details": item.pk,
            "zone_edit": zone.pk, "zone_delete": zone.pk, "offer_answer": offer.pk, "customer_detail": placed.customer.pk,
            **dict.fromkeys(
                ["order_detail", "order_move", "order_cancel", "order_return", "order_delete", "order_paid",
                 "order_payment", "order_payment_remove", "order_credit"], placed.number
            ),
        }  # fmt: skip
        self.line = placed.lines.get()
        # Everything a page might act on, all at once.
        self.data = {
            "status": "confirmed", "paid": "yes", "action": "accept", "amount": "150", "line": self.line.pk, "was": 0,
            "quantity": 1, "can_resell": "yes", "reason": "size", "name": "Hacked", "category": "bags", "sells": "bags", "fee": 1, "price": 1, "cost": 1,
            "size": "One size", "stock": 1, "form_key": uuid.uuid4(), "store": self.theirs.pk, "owner": self.theirs.owner_id,
        }  # fmt: skip

    def snapshot(self):
        models = [Store, Item, DeliveryZone, Order, OrderItem, Customer, PriceRequest, OrderPayment]
        rows = [list(model._base_manager.order_by("pk").values()) for model in models]
        sizes = [list(item.sizes.values()) for item in Item.everything.order_by("pk")]
        return rows, sizes

    def addresses(self):
        for name, needs in vendor_pages():
            if needs:
                self.assertIn(name, self.targets, "Add this new page to the targets.")
            yield name, reverse(name, args=[self.targets[name]] if needs else [])

    def test_there_are_pages_to_attack(self):
        self.assertGreater(len(list(self.addresses())), 25)

    def test_another_vendor_cannot_open_or_change_anything(self):
        before = self.snapshot()
        for name, url in self.addresses():
            with self.subTest(name):
                page = self.client.get(url, {"q": "", "period": "all"}, follow=False)
                if name in self.targets:
                    self.assertIn(page.status_code, (404, 405))
                    self.assertEqual(self.client.post(url, self.data).status_code, 404)
                self.assertNotContains(page, SECRET, status_code=page.status_code)
        self.assertEqual(self.snapshot(), before)

    def test_adding_things_puts_them_in_your_own_shop(self):
        self.client.post(reverse("zone_add"), {"name": "Osu", "fee": 5, "store": self.theirs.pk})
        photo = {"photo": make_photo(), "name": "Mine", "category": "bags", "price": 5, "cost": 1, "size": "S", "stock": 1}
        self.client.post(reverse("item_add"), {**photo, "store": self.theirs.pk})
        self.assertEqual(DeliveryZone.objects.get(name="Osu").store, self.store)
        self.assertEqual(Item.objects.get(name="Mine").store, self.store)

    def test_without_logging_in(self):
        before = self.snapshot()
        for name, url in self.addresses():
            for method in (Client().get, Client().post):
                with self.subTest(name):
                    response = method(url, self.data if method.__name__ == "post" else None)
                    if response.status_code != 405:
                        self.assertRedirects(response, f"/login/?next={url}", fetch_redirect_response=False)
        self.assertEqual(self.snapshot(), before)

    def test_another_website_cannot_press_our_buttons(self):
        """A form on a bad website, sent from a logged-in vendor's own browser, has no secret code in it."""
        browser = Client(enforce_csrf_checks=True)
        browser.force_login(self.theirs.owner)
        before = self.snapshot()
        for name, url in self.addresses():
            with self.subTest(name):
                self.assertIn(browser.post(url, self.data).status_code, (302, 403))
        self.assertEqual(self.snapshot(), before)

    @override_settings(EXPLORE=True)
    def test_customers_never_see_what_an_item_cost(self):
        self.item.sizes.update(stock=5)
        placed, offer = order(self.item), ask(self.item)
        Item.objects.filter(pk=self.item.pk).update(cost="117.31")
        OrderItem.objects.update(cost="117.31")
        for url in ["/items/", "/ama-fashion/", "/ama-fashion/black-shirt/", placed.get_absolute_url(), offer.get_absolute_url(),
                    f"/ama-fashion/black-shirt/order/?size={self.size.pk}"]:  # fmt: skip
            self.assertNotContains(Client().get(url), "117.31")

    def test_typed_code_is_shown_as_text(self):
        bad = "<script>alert(1)</script>"
        self.item.sizes.update(stock=5)
        Item.objects.filter(pk=self.item.pk).update(name=bad, description=bad)
        self.item.refresh_from_db()
        placed = order(self.item, name=bad, address=bad, note=bad)
        offer = ask(self.item, name=bad, note=bad)
        pages = ["dashboard", "orders", "customers", "offers", "items", "sales"]
        urls = [reverse(page) for page in pages] + [reverse("order_detail", args=[placed.number])]
        urls += ["/ama-fashion/", "/ama-fashion/black-shirt/", placed.get_absolute_url(), offer.get_absolute_url()]
        for url in urls:
            page = self.client.get(url, {"q": bad} if url == reverse("orders") else None)
            self.assertNotContains(page, bad)
            self.assertIn("default-src 'self'", page["Content-Security-Policy"])
            self.assertNotIn("script-src", page["Content-Security-Policy"])


class StrangeRequestTests(OrderTestCase):
    def test_characters_the_database_cannot_store(self):
        for url in ["/items/?q=%00", "/ama-fashion/?size=%00", "/photo/x%00.jpg", "/shops/?name=%00"]:
            self.assertEqual(self.client.get(url).status_code, 400, url)
        data = {"photo": make_photo(), "name": "Shirt", "price": 5, "cost": 1, "size": "S\0", "stock": 1}
        self.assertContains(self.client.post(reverse("item_add"), data), "Each size needs a name")

    def test_huge_uploads_are_refused_before_reading_them(self):
        response = self.client.post("/login/", {}, CONTENT_LENGTH=str(40 * 1024 * 1024))
        self.assertEqual(response.status_code, 413)

    def test_a_small_file_holding_a_giant_picture(self):
        for kind in ["PNG", "WEBP"]:
            with self.assertRaisesMessage(Exception, "too large"):
                prepare_photo(make_photo((3700, 3700), kind))
        prepare_photo(make_photo((3700, 3700)))  # An ordinary phone photo is fine.

    def test_a_comment_inside_a_photo_is_dropped(self):
        self.assertNotIn(b"my address", prepare_photo(make_photo(comment=b"my address")).read())

    def test_photos_in_a_day(self):
        with mock.patch("catalog.forms.allow_photo", return_value=False):
            data = {"photo": make_photo(), "name": "Shirt", "price": 5, "cost": 1, "size": "S", "stock": 1}
            self.assertContains(self.client.post(reverse("item_add"), data), "a lot of photos")


class PaymentAlertTests(OrderTestCase):
    def save(self, number, **changes):
        momo = {"momo_network": "mtn", "momo_number": number, "momo_name": "Ama Test"} if number else {}
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", **momo, "password": "a-long-password", **changes}
            )
        self.assertEqual(response.status_code, 302)

    def test_the_owner_hears_when_the_payment_number_changes(self):
        self.save("0555550142")  # Order emails are off here, because their box isn't ticked.
        self.assertEqual(mail.outbox[0].to, [get_user_model().objects.get(store=self.store).email])
        self.assertIn("MTN MoMo, ending in 0142", mail.outbox[0].body)
        self.assertIn("If this wasn't you", mail.outbox[0].body)
        self.save("055 555 0142", name="New Name")  # The same number, typed another way.
        self.assertEqual(len(mail.outbox), 1)
        self.save("0555550199")
        self.save("")
        self.assertEqual(len(mail.outbox), 3)


class ShopNameTests(SimpleTestCase):
    def test_a_shop_cannot_take_the_address_of_our_own_page(self):
        ours = {str(each.pattern).split("/")[0] for each in get_resolver().url_patterns}
        for each in get_resolver().url_patterns:
            if not isinstance(each, URLPattern) and not str(each.pattern):
                ours |= {str(page.pattern).split("/")[0] for page in each.url_patterns}
        ours = {word for word in ours if word and "<" not in word and word.replace("-", "").isalpha()}
        self.assertGreater(len(ours), 15)
        self.assertEqual(ours - RESERVED_SLUGS, set())


class SameMomentTests(TransactionTestCase):
    """Two taps at once both pass the first check, so the database has to refuse the second."""

    details = {"email": "ama@example.com", "password1": "a-long-password", "password2": "a-long-password"}

    def test_signing_up(self):
        get_user_model().objects.create_user("ama@example.com", "a-long-password")
        with mock.patch("accounts.forms.SignUpForm.validate_unique"):  # As if it wasn't there a moment ago.
            page = self.client.post(reverse("signup"), self.details)
        self.assertContains(page, "already has an account")

    def test_two_people_with_the_same_shop_name(self):
        make_store()
        user = get_user_model().objects.create_user("esi@example.com", "a-long-password")
        self.client.force_login(user)
        with mock.patch("stores.models.make_slug", side_effect=["ama-fashion", "ama-fashion-2"]):
            page = self.client.post(reverse("store_create"), {"name": "Ama Fashion", "sells": "clothes", "whatsapp": "0555550142"})
        self.assertRedirects(page, reverse("dashboard"))
        self.assertEqual(user.store.slug, "ama-fashion-2")

    def test_opening_a_shop_with_a_double_tap(self):
        user = get_user_model().objects.create_user("esi@example.com", "a-long-password")
        self.client.force_login(user)
        check = StoreCreateForm.is_valid

        def first_tap_finishes_now(form):
            Store.objects.create(owner=user, name="Esi Wear", whatsapp="+233555550142")
            return check(form)

        with mock.patch.object(StoreCreateForm, "is_valid", first_tap_finishes_now):
            page = self.client.post(reverse("store_create"), {"name": "Esi Wear", "sells": "clothes", "whatsapp": "0555550142"})
        self.assertRedirects(page, reverse("dashboard"))
        self.assertEqual(Store.objects.count(), 1)
