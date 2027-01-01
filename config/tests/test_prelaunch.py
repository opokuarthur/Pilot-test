"""One test for each thing the pre-launch audit found. The TNB numbers are in docs/prelaunch/RISK_REGISTER.md."""

import logging
import time
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.db import DatabaseError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django_otp.oath import TOTP
from django_otp.plugins.otp_totp.models import TOTPDevice

from catalog.models import Item, LinkTap
from catalog.tests.helpers import item_data
from config.errors import EmailErrors
from offers.models import PriceRequest
from offers.tests.test_offers import ask
from orders.models import Customer, Order, Review
from orders.services import CannotOrder, forget_customer
from orders.tests.helpers import OrderTestCase, order
from stores.models import Report, Store
from stores.tests.test_store import make_store

PASSWORD = "a-long-password"  # What make_store gives every owner.
User = get_user_model()


def code_for(device):
    totp = TOTP(device.bin_key, device.step, device.t0, device.digits, device.drift)
    totp.time = time.time()
    return f"{totp.token():06}"


def owner_browser():
    """Logged in as us, with the phone app's code given too."""
    browser = Client()
    browser.force_login(User.objects.create_superuser("me@example.com", PASSWORD))
    browser.get("/owner/")
    browser.post("/owner/", {"code": code_for(TOTPDevice.objects.get())})
    return browser


class OwnerSecondStepTests(TestCase):
    """TNB-02"""

    def setUp(self):
        self.owner = User.objects.create_superuser("me@example.com", PASSWORD)
        self.client.force_login(self.owner)
        self.pages = ["/admin/", "/admin/accounts/user/", "/admin/orders/customer/", "/join/list/", "/join/list/download/"]

    def test_a_password_alone_opens_none_of_our_pages(self):
        for page in self.pages:
            self.assertRedirects(self.client.get(page), f"/owner/?next={page}", fetch_redirect_response=False)
        self.client.post("/admin/accounts/user/add/", {"email": "x@example.com"})
        self.assertEqual(User.objects.count(), 1)

    def test_connecting_the_app_then_logging_in_again(self):
        device = TOTPDevice.objects.create(user=self.owner, confirmed=False)
        page = self.client.get("/owner/")
        self.assertContains(page, "otpauth://totp/TapnBuy")
        self.assertContains(self.client.post("/owner/", {"code": "000 000"}), "the code. Wait")
        TOTPDevice.objects.update(throttling_failure_count=0, throttling_failure_timestamp=None)
        code = code_for(device)
        self.assertRedirects(self.client.post("/owner/?next=/join/list/", {"code": code}), "/join/list/")
        for page in self.pages:
            self.assertEqual(self.client.get(page).status_code, 200, page)

        again = Client()
        again.force_login(self.owner)
        page = again.get("/owner/")
        self.assertNotContains(page, "otpauth")  # The key is never shown twice.
        again.post("/owner/", {"code": code})  # The same code can't be used twice either.
        self.assertEqual(again.get("/admin/").status_code, 302)

    def test_it_never_leads_to_another_website(self):
        self.client.get("/owner/")
        answer = self.client.post("/owner/?next=https://bad.example", {"code": code_for(TOTPDevice.objects.get())})
        self.assertRedirects(answer, "/admin/")

    def test_a_vendor_is_told_the_page_does_not_exist(self):
        self.client.force_login(make_store().owner)
        self.assertEqual(self.client.get("/owner/").status_code, 404)
        self.assertEqual(TOTPDevice.objects.count(), 0)

    @override_settings(OWNER_EMAIL="me@example.com", OWNER_PASSWORD="a-very-long-password", OWNER_NEW_PHONE=True)
    def test_a_lost_phone(self):
        TOTPDevice.objects.create(user=self.owner)
        call_command("make_owner", stdout=mock.Mock())
        self.assertEqual(TOTPDevice.objects.count(), 0)


class ClosedShopTests(OrderTestCase):
    """TNB-03"""

    def close(self):
        self.store.is_listed = True
        self.store.save()
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            owner_browser().post(reverse("admin:stores_store_changelist"), {"action": "close_shops", "_selected_action": [self.store.pk]})
        self.store.refresh_from_db()

    @override_settings(EXPLORE=True)
    def test_customers_cannot_see_or_order_but_the_vendor_can_finish(self):
        placed, guest = order(self.item), Client()
        self.close()
        self.assertEqual(mail.outbox[0].to, [self.store.owner.email])
        for page in ["/ama-fashion/", "/ama-fashion/black-shirt/", f"/ama-fashion/black-shirt/order/?size={self.size.pk}",
                     f"/ama-fashion/black-shirt/offer/?size={self.size.pk}", "/cart/ama-fashion/", "/cart/ama-fashion/order/"]:  # fmt: skip
            self.assertEqual(guest.get(page).status_code, 404, page)
        for page in ["/shops/", "/items/"]:
            self.assertNotContains(guest.get(page), "ama-fashion")
        self.assertEqual(guest.get("/shops/?name=ama-fashion").status_code, 200)  # Not sent to the shop.
        with self.assertRaisesMessage(CannotOrder, "closed"):
            order(self.item)
        self.assertEqual(guest.get(placed.get_absolute_url()).status_code, 200)
        self.assertContains(self.client.get(reverse("orders")), "closed to customers")
        self.client.post(reverse("order_move", args=[placed.number]), {"status": "new"})
        placed.refresh_from_db()
        self.assertEqual(placed.status, "confirmed")

    def test_nobody_is_told_to_send_money_to_a_closed_shop(self):
        Store.objects.update(momo_network="mtn", momo_number="+233555550142", momo_name="Ama Test")
        placed = order(self.item, payment="momo")
        self.assertContains(Client().get(placed.get_absolute_url()), "055 555 0142")
        self.store.refresh_from_db()
        self.close()
        self.assertNotContains(Client().get(placed.get_absolute_url()), "055 555 0142")

    def test_a_blocked_owners_shop_is_gone_too(self):
        User.objects.filter(pk=self.store.owner_id).update(is_active=False)
        self.assertEqual(Client().get("/ama-fashion/").status_code, 404)

    def test_a_vendor_cannot_open_it_again(self):
        self.close()
        self.client.post(reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", "closed_at": ""})
        self.assertEqual(Client().get("/ama-fashion/").status_code, 404)

    def test_an_item_we_took_down_stays_down(self):
        self.item.taken_down = True
        self.item.save()
        page = reverse("item_edit", args=[self.item.pk])
        self.assertNotContains(self.client.get(page), "customers can see this item")
        self.client.post(page, item_data(is_published="on", taken_down=""))
        self.assertEqual(Client().get("/ama-fashion/black-shirt/").status_code, 404)


@override_settings(ALERT_EMAIL="me@example.com")
class ReportTests(OrderTestCase):
    """TNB-03"""

    def test_a_customer_reports_a_shop_and_the_vendor_never_sees_it(self):
        self.assertContains(Client().get("/ama-fashion/"), "/report/ama-fashion/")
        with self.captureOnCommitCallbacks(execute=True):
            page = Client().post("/report/ama-fashion/", {"reason": "scam", "details": "<b>I paid</b>", "contact": "0555550177"})
        self.assertContains(page, "Thank you")
        self.assertEqual(mail.outbox[-1].to, ["me@example.com"])
        self.assertNotIn("I paid</b>", mail.outbox[-1].body)
        for name in ["dashboard", "store_edit", "customers"]:
            self.assertNotContains(self.client.get(reverse(name)), "0555550177")
        self.assertEqual(self.client.get("/admin/stores/report/").status_code, 302)
        self.store.delete()
        self.assertEqual(Report.objects.get().shop_name, "Ama Fashion")

    def test_too_many_from_one_place(self):
        for _ in range(11):
            page = Client().post("/report/ama-fashion/", {"reason": "fake", "details": "x"})
        self.assertEqual((page.status_code, Report.objects.count()), (429, 10))


class AccountTests(OrderTestCase):
    """TNB-04, TNB-05 and TNB-06"""

    def test_deleting_an_account_needs_the_password_and_erases_everything(self):
        order(self.item)
        theirs = make_store("Kofi Wear", "kofi@example.com")
        page = reverse("account_delete")
        self.assertContains(self.client.post(page, {"password": "wrong"}), "your password")
        self.assertEqual(User.objects.count(), 2)
        self.assertRedirects(self.client.post(page, {"password": PASSWORD}), "/login/")
        self.assertEqual((list(Store.objects.all()), list(User.objects.all())), ([theirs], [theirs.owner]))
        self.assertFalse(Order.objects.exists() or Customer.objects.exists() or Item.everything.exists())
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 302)

    def test_someone_without_a_shop_can_leave_and_staff_cannot(self):
        browser = Client()
        browser.force_login(User.objects.create_user("new@example.com", PASSWORD))
        browser.post(reverse("account_delete"), {"password": PASSWORD})
        self.assertFalse(User.objects.filter(email="new@example.com").exists())
        self.assertEqual(owner_browser().post(reverse("account_delete"), {"password": PASSWORD}).status_code, 404)

    def test_changing_the_password_logs_out_everyone_else(self):
        other_phone = Client()
        other_phone.force_login(self.store.owner)
        new = {"new_password1": "another-long-one", "new_password2": "another-long-one"}
        page = reverse("password_change")
        self.assertContains(self.client.post(page, {"old_password": "wrong", **new}), "your password")
        self.assertRedirects(self.client.post(page, {"old_password": PASSWORD, **new}), reverse("login_details"))
        self.assertEqual(self.client.get(reverse("dashboard")).status_code, 200)
        self.assertEqual(other_phone.get(reverse("dashboard")).status_code, 302)

    def test_guessing_the_password_on_an_unlocked_phone(self):
        for _ in range(10):
            self.client.post(reverse("account_delete"), {"password": "guess"})
        self.assertContains(self.client.post(reverse("account_delete"), {"password": PASSWORD}), "Too many tries")
        self.assertEqual(User.objects.count(), 1)

    def test_moving_the_money_to_another_number_needs_the_password(self):
        momo = {"momo_network": "mtn", "momo_number": "0555550142", "momo_name": "Ama Test"}
        data = {"name": "Ama Fashion", "whatsapp": "0555550142", **momo}
        self.assertEqual(self.client.post(reverse("store_edit"), data).status_code, 302)  # The first time is free.
        for change in [{"momo_number": "0555550199"}, {"momo_name": "Thief"}, dict.fromkeys(momo, "")]:
            self.assertContains(self.client.post(reverse("store_edit"), {**data, **change}), "your password")
        self.store.refresh_from_db()
        self.assertEqual(self.store.momo, ("mtn", "+233555550142", "Ama Test"))
        self.assertEqual(self.client.post(reverse("store_edit"), {**data, "name": "New"}).status_code, 302)
        self.client.post(reverse("store_edit"), {**data, "momo_number": "0555550199", "password": PASSWORD})
        self.store.refresh_from_db()
        self.assertEqual(self.store.momo_number, "+233555550199")


class HealthTests(OrderTestCase):
    """TNB-07 and TNB-15"""

    def test_it_says_up_or_down_and_nothing_else(self):
        self.assertEqual(Client().get("/healthz/").content, b"ok")
        with mock.patch("config.health.allow", side_effect=DatabaseError("secret")):
            page = Client().get("/healthz/")
        self.assertEqual((page.status_code, page.content), (503, b"down"))

    def test_it_clears_old_visits_once_a_day(self):
        with mock.patch("config.health.call_command") as tidy:
            Client().get("/healthz/")
            Client().get("/healthz/")
        tidy.assert_called_once_with("clearsessions")

    @override_settings(ALERT_EMAIL="me@example.com")
    def test_a_crash_is_emailed_without_private_details(self):
        EmailErrors.sent.clear()
        placed, handler = order(self.item), EmailErrors()
        logger = logging.getLogger("django.request")
        logger.addHandler(handler)
        self.addCleanup(logger.removeHandler, handler)
        mail.outbox.clear()
        guest = Client(raise_request_exception=False)
        with mock.patch("orders.storefront.remember", side_effect=ValueError("Efua Test")):
            for _ in range(3):
                page = guest.get(placed.get_absolute_url())
        self.assertContains(page, "Something went wrong", status_code=500)
        self.assertEqual(len(mail.outbox), 1)
        words = mail.outbox[0].subject + mail.outbox[0].body
        self.assertIn("order_track", words)
        for private in [placed.token, "Efua", "+233555550190"]:
            self.assertNotIn(private, words)


class HonestNumbersTests(OrderTestCase):
    """TNB-11"""

    page = "/ama-fashion/black-shirt/?from=instagram"

    def views(self):
        return sum(LinkTap.objects.values_list("count", flat=True))

    def test_a_program_without_cookies_cannot_make_up_views(self):
        for _ in range(40):
            Client().get(self.page, HTTP_USER_AGENT="Mozilla/5.0")
        self.assertEqual(self.views(), 30)
        Client().get(self.page, HTTP_USER_AGENT="Mozilla/5.0", REMOTE_ADDR="10.1.1.1")
        self.assertEqual(self.views(), 31)

    def test_only_opening_the_page_counts(self):
        Client().head(self.page)
        Client().get(self.page, HTTP_USER_AGENT="python-requests/2.0")
        self.assertEqual(self.views(), 0)


class SafeBrowserTests(TestCase):
    """TNB-12, TNB-13 and TNB-21"""

    def test_headers(self):
        page = self.client.get("/login/")
        self.assertIn("frame-ancestors 'self'", page["Content-Security-Policy"])
        self.assertIn("camera=()", page["Permissions-Policy"])

    def test_a_form_without_its_secret_code(self):
        page = Client(enforce_csrf_checks=True).post("/login/", {})
        self.assertContains(page, "Nothing was saved", status_code=403)

    def test_a_reset_link_runs_out_after_two_hours(self):
        make_store()
        self.client.post("/password-reset/", {"email": "ama@example.com"})
        self.assertIn("for 2 hours", mail.outbox[0].body)
        link = next(word for word in mail.outbox[0].body.split() if "/reset/" in word).partition("testserver")[2]
        self.assertContains(self.client.get(link, follow=True), "new_password1")
        from django.contrib.auth.tokens import PasswordResetTokenGenerator as Tokens

        later = Tokens()._now() + __import__("datetime").timedelta(hours=2, minutes=1)
        with mock.patch.object(Tokens, "_now", return_value=later):
            self.assertNotContains(Client().get(link, follow=True), "new_password1")


class AdminTests(OrderTestCase):
    """TNB-17, TNB-18 and TNB-23"""

    def test_even_we_cannot_move_a_shops_money(self):
        Store.objects.update(momo_network="mtn", momo_number="+233555550142", momo_name="Ama Test")
        page = reverse("admin:stores_store_change", args=[self.store.pk])
        browser = owner_browser()
        self.assertNotContains(browser.get(page), 'name="momo_number"')
        browser.post(page, {"name": "Ama Fashion", "momo_number": "+233555550199", "colour": "#153d30", "most_active": "[]",
                            "zones-TOTAL_FORMS": 0, "zones-INITIAL_FORMS": 0})  # fmt: skip
        self.store.refresh_from_db()
        self.assertEqual(self.store.momo_number, "+233555550142")

    @override_settings(EXPLORE=True)
    def test_we_recommend_only_shops_with_a_confirmed_email(self):
        Store.objects.update(is_listed=True)
        self.assertContains(Client().get("/items/"), "Black Shirt")
        User.objects.update(email_confirmed_at=None)
        for page in ["/items/", "/shops/"]:
            self.assertNotContains(Client().get(page), "/ama-fashion/")
        self.assertEqual(Client().get("/ama-fashion/").status_code, 200)

    def test_erasing_a_customer_keeps_the_sale_and_nothing_about_them(self):
        placed = order(self.item, note="Call my sister", address="Blue gate")
        asked = ask(self.item, phone="+233555550190", name="Efua Test")
        Review.objects.create(order=placed, store=self.store, stars=5, words="From Efua")
        theirs = make_store("Kofi Wear", "kofi@example.com")
        from catalog.tests.helpers import make_item

        kept = order(make_item(theirs))
        page = reverse("admin:orders_customer_changelist")
        owner_browser().post(page, {"action": "forget", "_selected_action": [placed.customer.pk]})
        after = Order.objects.get(pk=placed.pk)
        self.assertEqual((after.total, after.customer, after.name), (placed.total, None, "Deleted customer"))
        self.assertFalse(after.address or after.note or Review.objects.exists() or PriceRequest.objects.filter(pk=asked.pk).exists())
        self.assertEqual(Client().get(placed.get_absolute_url()).status_code, 404)
        self.assertEqual(Customer.objects.get().store, theirs)  # The same phone at another shop is that shop's record.
        self.assertEqual(Order.objects.get(pk=kept.pk).name, "Efua Test")
        for name in ["orders", "customers", "offers", "sales"]:
            self.assertNotContains(self.client.get(reverse(name)), "Efua")

    def test_erasing_is_all_or_nothing(self):
        placed = order(self.item)
        with mock.patch.object(Customer, "delete", side_effect=DatabaseError), self.assertRaises(DatabaseError):
            forget_customer(placed.customer)
        self.assertTrue(Customer.objects.exists())
