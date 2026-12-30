import threading
import uuid
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.db import connection
from django.test import Client, RequestFactory, TestCase, TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounts import limits
from accounts.models import Limit
from offers.models import PriceRequest
from orders.models import Order
from orders.tests.helpers import OrderTestCase
from stores.tests.test_store import make_store

User = get_user_model()
RIGHT = "a-long-password"
HERE, THERE = {"REMOTE_ADDR": "192.0.2.1"}, {"REMOTE_ADDR": "192.0.2.2"}


def later(**time):
    return mock.patch("accounts.limits.timezone.now", return_value=timezone.now() + timedelta(**time))


class LoginLimitTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("ama@example.com", RIGHT)

    def log_in(self, password="wrong", email="ama@example.com", place=HERE, page="login"):
        return Client().post(reverse(page), {"username": email, "password": password}, **place)

    def test_guessing_is_stopped_even_with_the_right_password(self):
        for _ in range(10):
            self.assertContains(self.log_in(), "don&#x27;t match")
        self.assertContains(self.log_in(RIGHT), "Too many tries")
        self.assertContains(self.log_in(RIGHT, email="AMA@example.com"), "Too many tries")
        self.assertContains(self.log_in(RIGHT, page="admin:login"), "Too many tries")

        self.assertEqual(self.log_in(RIGHT, place=THERE).status_code, 302)  # The owner still gets in.
        with later(minutes=16):
            self.assertEqual(self.log_in(RIGHT).status_code, 302)

    def test_getting_in_clears_earlier_mistakes(self):
        for _ in range(3):
            for _ in range(8):
                self.log_in()
            self.assertEqual(self.log_in(RIGHT).status_code, 302)

    def test_guesses_from_many_places(self):
        for number in range(50):
            self.log_in(place={"REMOTE_ADDR": f"198.51.100.{number}"})
        self.assertContains(self.log_in(RIGHT, place=THERE), "Too many tries")

    def test_guesses_at_many_accounts(self):
        for number in range(100):
            limits.allow_login(f"{number}@example.com", "192.0.2.1")
        self.assertContains(self.log_in(RIGHT), "Too many tries")

    def test_unknown_accounts_look_the_same(self):
        for _ in range(10):
            self.log_in(email="nobody@example.com")
        self.assertContains(self.log_in(email="nobody@example.com"), "Too many tries")

    def test_a_new_password_lets_the_owner_in(self):
        for _ in range(11):
            self.log_in()
        client = Client(**HERE)
        client.post(reverse("password_reset"), {"email": "ama@example.com"})
        link = next(word for word in mail.outbox[0].body.split() if "/reset/" in word)
        page = client.get(link, follow=True)
        client.post(page.redirect_chain[-1][0], {"new_password1": "another-long-one", "new_password2": "another-long-one"})
        self.assertEqual(self.log_in("another-long-one").status_code, 302)

    def test_reset_emails(self):
        def ask(email, place=HERE):
            return Client().post(reverse("password_reset"), {"email": email}, **place)

        for email in ["ama@example.com", "AMA@example.com", "ama@example.com"]:
            self.assertEqual(ask(email).status_code, 302)
        self.assertContains(ask("ama@example.com", THERE), "several links already")
        self.assertEqual(len(mail.outbox), 3)
        for _ in range(3):
            self.assertEqual(ask("nobody@example.com", THERE).status_code, 302)
        self.assertContains(ask("nobody@example.com", THERE), "several links already")

    def test_sign_ups(self):
        for _ in range(60):
            limits.allow_signup("192.0.2.1")
        data = {"email": "new@example.com", "password1": RIGHT, "password2": RIGHT}
        page = Client().post(reverse("signup"), data, **HERE)
        self.assertContains(page, "Too many accounts", status_code=429)
        self.assertEqual(Client().post(reverse("signup"), data, **THERE).status_code, 302)


class CustomerLimitTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.item.sizes.update(stock=100)
        self.count = 0

    def send(self, page, place=HERE, **changes):
        self.count += 1
        data = {
            "quantity": "1", "name": "Efua", "phone": f"05555501{self.count:02}", "address": "Osu", "payment": "cash",
            "price_shown": "200", "asked": "150", "form_key": uuid.uuid4(), **changes,
        }  # fmt: skip
        return Client().post(f"/ama-fashion/black-shirt/{page}/?size={self.size.pk}", data, **place)

    def test_fake_orders_with_a_new_phone_each_time(self):
        key = uuid.uuid4()
        self.send("order", price_shown="1")  # Refused, so it isn't counted.
        for _ in range(19):
            self.assertEqual(self.send("order").status_code, 302)
        placed = self.send("order", form_key=key)
        self.assertEqual(self.send("order", form_key=key).url, placed.url)  # A double tap still works.
        self.assertContains(self.send("order"), "Too many orders")
        self.assertEqual((Order.objects.count(), self.stock()), (20, 80))

        self.assertEqual(self.send("order", THERE).status_code, 302)
        with later(minutes=61):
            self.assertEqual(self.send("order").status_code, 302)

    def test_fake_price_requests(self):
        for _ in range(20):
            self.assertEqual(self.send("offer").status_code, 302)
        self.assertContains(self.send("offer"), "Too many requests")
        self.assertEqual(PriceRequest.objects.count(), 20)

    def test_one_shop_does_not_use_up_another(self):
        other = make_store("Kofi Wear", "kofi@example.com")
        for _ in range(21):
            limits.allow_customer("order", other, "192.0.2.1")
        self.assertEqual(self.send("order").status_code, 302)


class CounterTests(TestCase):
    def ip(self, **headers):
        return limits.visitor_ip(RequestFactory().get("/", **headers))

    def test_address(self):
        self.assertEqual(self.ip(REMOTE_ADDR="192.0.2.1", HTTP_X_FORWARDED_FOR="1.1.1.1"), "192.0.2.1")
        with override_settings(VISITOR_IP_HEADER="HTTP_CF_CONNECTING_IP"):
            self.assertEqual(self.ip(HTTP_CF_CONNECTING_IP="192.0.2.7", HTTP_X_FORWARDED_FOR="1.1.1.1"), "192.0.2.7")
            self.assertEqual(self.ip(HTTP_CF_CONNECTING_IP="rubbish"), "")
            self.assertEqual(self.ip(), "")  # We never blame everyone for one visitor.
        same = [self.ip(REMOTE_ADDR=f"2001:db8:1:2::{end}") for end in (1, 2)]
        self.assertEqual(same, ["2001:db8:1:2::/64"] * 2)

    def test_nothing_private_is_kept_and_old_counters_go(self):
        limits.allow_login("ama@example.com", "192.0.2.1")
        self.assertFalse(Limit.objects.filter(key__contains="ama").exists())
        self.assertEqual({len(key) for key in Limit.objects.values_list("key", flat=True)}, {64})
        with later(hours=2), self.captureOnCommitCallbacks(execute=True):
            limits.allow_signup("192.0.2.1")
        self.assertEqual(Limit.objects.count(), 1)


class ManyAtOnceTests(TransactionTestCase):
    def test_tries_at_the_same_moment_are_all_counted(self):
        results = []

        def attempt():
            try:
                results.append(limits.allow("test", most=5, within=limits.HOUR))
            finally:
                connection.close()

        threads = [threading.Thread(target=attempt) for _ in range(12)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual((results.count(True), results.count(False)), (5, 7))
