import re
import time
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import Client, override_settings
from django.urls import reverse

from offers.tests.test_offers import ask
from orders.models import Order
from orders.tests.helpers import OrderTestCase, order
from shoppers.models import Shopper

EMAIL = "efua@example.com"


class ShopperTestCase(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.size.stock = 50
        self.size.save()
        self.phone = Client()

    def ask_code(self, browser, email=EMAIL, **query):
        return browser.post(reverse("shopper_sign_in", query=query), {"email": email})

    def code(self):
        return re.search(r"\d{6}", mail.outbox[-1].body)[0]

    def sign_in(self, browser=None, email=EMAIL, **query):
        browser = browser or self.phone
        self.ask_code(browser, email, **query)
        return browser.post(reverse("shopper_code"), {"code": self.code()})

    def put_in_basket(self, browser, times=1):
        for _ in range(times):
            browser.post("/ama-fashion/black-shirt/choose/", {"size": self.size.pk, "do": "basket"})

    def in_basket(self, browser):
        return [row["quantity"] for row in browser.get("/cart/ama-fashion/").context["rows"]]

    def yours(self, browser):
        return [each["url"] for _, part in browser.get("/orders/").context["parts"] for each in part]


class SignInTests(ShopperTestCase):
    def test_a_code_opens_an_account(self):
        response = self.sign_in(email="Efua@Example.com ")
        self.assertRedirects(response, reverse("all_orders"))
        self.assertEqual(mail.outbox[0].to, [EMAIL])
        self.assertEqual(Shopper.objects.get().email, EMAIL)
        self.assertContains(self.phone.get(reverse("shopper_account")), EMAIL)

        self.sign_in(Client())
        self.assertEqual(Shopper.objects.count(), 1)

    def test_asking_does_not_make_an_account_or_say_if_there_is_one(self):
        Shopper.objects.create(email=EMAIL)
        pages = []
        for email in [EMAIL, "nobody@example.com"]:
            browser = Client()
            self.ask_code(browser, email)
            page = browser.get(reverse("shopper_code")).content.decode().replace(email, "")
            pages.append(re.sub(r'name="csrf\w+" value="\w+"', "", page))
        self.assertEqual(*pages)
        self.assertEqual(Shopper.objects.count(), 1)

    def test_wrong_codes_run_out(self):
        self.ask_code(self.phone)
        code = self.code()
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            response = self.phone.post(reverse("shopper_code"), {"code": wrong})
        self.assertRedirects(response, reverse("shopper_sign_in"))
        self.phone.post(reverse("shopper_code"), {"code": code})
        self.assertRedirects(self.phone.get(reverse("shopper_account")), reverse("shopper_sign_in"))

    def test_guesses_are_counted_even_if_the_session_forgets(self):
        self.ask_code(self.phone)
        code = self.code()
        kept = self.phone.session["code"]
        for number in range(6):
            session = self.phone.session
            session["code"] = kept
            session.save()
            self.phone.post(reverse("shopper_code"), {"code": f"{(int(code) + 1 + number) % 1_000_000:06}"})
        session = self.phone.session
        session["code"] = kept
        session.save()
        self.phone.post(reverse("shopper_code"), {"code": code})
        self.assertNotIn("shopper", self.phone.session)

    def test_code_works_once_for_ten_minutes_in_one_browser(self):
        self.ask_code(self.phone)
        code = self.code()
        thief = Client()
        self.assertRedirects(thief.post(reverse("shopper_code"), {"code": code}), reverse("shopper_sign_in"))
        self.ask_code(thief, "thief@example.com")
        thief.post(reverse("shopper_code"), {"code": code})
        self.assertFalse(Shopper.objects.filter(email=EMAIL).exists())
        with mock.patch("shoppers.signin.time.time", return_value=time.time() + 601):
            self.phone.post(reverse("shopper_code"), {"code": code})
        self.assertFalse(Shopper.objects.exists())
        self.phone.post(reverse("shopper_code"), {"code": f"{code[:3]} {code[3:]}"})
        self.assertTrue(Shopper.objects.exists())
        self.assertNotIn("code", self.phone.session)

    def test_nobody_can_fill_an_inbox(self):
        for _ in range(8):
            response = self.ask_code(self.phone)
        self.assertEqual(len(mail.outbox), 5)
        self.assertContains(response, "several codes already")

    def test_it_says_so_when_the_email_cannot_be_sent(self):
        with mock.patch("shoppers.signin.send_mail", return_value=0):
            self.assertContains(self.ask_code(self.phone), "We couldn&#x27;t send the email")

    def test_the_session_changes_at_sign_in(self):
        self.ask_code(self.phone)
        before = self.phone.session.session_key
        self.phone.post(reverse("shopper_code"), {"code": self.code()})
        self.assertNotEqual(self.phone.session.session_key, before)
        self.assertGreater(self.phone.session.get_expiry_age(), 300 * 24 * 3600)

    def test_going_back_to_the_page_they_came_from(self):
        for number, (url, expected) in enumerate([
            ("/ama-fashion/", "/ama-fashion/"), ("https://evil.example/", "/orders/"), ("//evil.example", "/orders/"),
            ("/\\evil.example", "/orders/"), ("javascript:alert(1)", "/orders/"), ("dashboard", "/orders/"),
        ]):  # fmt: skip
            with self.subTest(url):
                response = self.sign_in(Client(), email=f"n{number}@example.com", next=url)
                self.assertRedirects(response, expected, fetch_redirect_response=False)


class KeepingTests(ShopperTestCase):
    def test_orders_requests_and_baskets_follow_them(self):
        placed, offer = order(self.item), ask(self.item)
        for thing in [placed, offer]:
            self.phone.get(thing.get_absolute_url())
        self.put_in_basket(self.phone, 2)
        self.sign_in()

        other = Client()
        self.put_in_basket(other)
        self.sign_in(other)
        for browser in [self.phone, other]:
            self.assertCountEqual(self.yours(browser), [placed.get_absolute_url(), offer.get_absolute_url()])
            self.assertEqual(self.in_basket(browser), [2])
        self.put_in_basket(other)
        self.assertEqual(self.in_basket(self.phone), [3])

        later = order(self.item)
        other.get(later.get_absolute_url())
        self.assertIn(later.get_absolute_url(), self.yours(self.phone))
        self.assertEqual(len(self.phone.get("/orders/ama-fashion/").context["parts"][1][1]), 2)

    def test_signing_out_leaves_nothing(self):
        self.phone.get(order(self.item).get_absolute_url())
        self.put_in_basket(self.phone)
        self.sign_in()
        self.phone.post(reverse("shopper_sign_out"))
        self.assertEqual((self.yours(self.phone), self.in_basket(self.phone)), ([], []))
        self.assertNotContains(self.phone.get("/orders/"), EMAIL)
        self.sign_in(self.phone, "kojo@example.com")
        self.assertEqual((self.yours(self.phone), self.in_basket(self.phone)), ([], []))

    def test_checkout_is_filled_in(self):
        self.sign_in()
        self.put_in_basket(self.phone)
        page = self.phone.get("/cart/ama-fashion/order/")
        form = page.context["form"]
        data = {name: form[name].value() or "" for name in form.fields}
        data |= {"name": "Efua Test", "phone": "0555550190", "address": "Near the school", "payment": "cash"}
        self.assertEqual(self.phone.post("/cart/ama-fashion/order/", data).status_code, 302)
        self.assertEqual(self.in_basket(self.phone), [])

        for url in ["/ama-fashion/black-shirt/order/?size=" + str(self.size.pk), "/cart/ama-fashion/order/"]:
            self.put_in_basket(self.phone)
            self.assertContains(self.phone.get(url, follow=True), "Near the school")
        self.assertNotContains(Client().get("/ama-fashion/black-shirt/order/?size=" + str(self.size.pk)), "Near the school")

    def test_changing_details(self):
        self.sign_in()
        url = reverse("shopper_account")
        self.assertContains(self.phone.post(url, {"name": "Efua", "phone": "12"}), "errorlist")
        self.phone.post(url, {"name": "Efua", "phone": "0555550190", "email": "x@example.com", "address": ""})
        shopper = Shopper.objects.get()
        self.assertEqual((shopper.name, shopper.phone, shopper.email), ("Efua", "+233555550190", EMAIL))

    def test_deleting_the_account_keeps_the_shops_orders(self):
        placed = order(self.item)
        self.phone.get(placed.get_absolute_url())
        self.sign_in()
        self.phone.post(reverse("shopper_delete"))
        self.assertFalse(Shopper.objects.exists())
        self.assertTrue(Order.objects.filter(pk=placed.pk).exists())
        self.assertEqual(self.phone.get(placed.get_absolute_url()).status_code, 200)

    def test_without_an_account_the_browser_remembers_for_a_year(self):
        self.put_in_basket(self.phone)
        self.assertGreater(self.phone.session.get_expiry_age(), 300 * 24 * 3600)
        other = Client()
        other.get(order(self.item).get_absolute_url())
        self.assertGreater(other.session.get_expiry_age(), 300 * 24 * 3600)


class ApartFromVendorsTests(ShopperTestCase):
    def test_a_customer_never_gets_into_a_dashboard(self):
        """Even with the same email as the vendor."""
        email = self.store.owner.email
        self.sign_in(email=email)
        self.assertRedirects(self.phone.get(reverse("dashboard")), "/login/?next=/dashboard/")
        self.assertEqual(get_user_model().objects.count(), 1)

    def test_vendors_never_see_the_account(self):
        self.sign_in()
        placed = order(self.item)
        self.phone.get(placed.get_absolute_url())
        for url in [reverse("order_detail", args=[placed.number]), reverse("customer_detail", args=[placed.customer.pk]),
                    reverse("order_download")]:  # fmt: skip
            self.assertNotContains(self.client.get(url), EMAIL)

    def test_one_customer_never_sees_anothers(self):
        placed = order(self.item)
        self.phone.get(placed.get_absolute_url())
        self.sign_in()
        other = Client()
        self.sign_in(other, "kojo@example.com")
        self.assertEqual(self.yours(other), [])

    @override_settings(SITE="vendor", CUSTOMER_URL="https://shop.example.com", VENDOR_URL="https://sell.example.com")
    def test_the_pages_are_on_the_customer_site_only(self):
        response = Client().get(reverse("shopper_sign_in"))
        self.assertRedirects(response, "https://shop.example.com/account/sign-in/", fetch_redirect_response=False)
        self.assertEqual(Client().post(reverse("shopper_code"), {"code": "123456"}).status_code, 404)
