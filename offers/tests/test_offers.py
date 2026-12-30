import threading
import uuid
from datetime import timedelta
from decimal import Decimal

from django.db import connection
from django.test import TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from catalog.tests.helpers import STORAGES, make_item
from offers import services
from offers.models import PriceRequest
from orders.models import Order
from orders.services import CannotOrder
from orders.tests.helpers import OrderTestCase, order
from stores.tests.test_store import make_store


def ask(item, asked=150, phone="+233555550190", **changes):
    details = {"name": "Efua Test", "note": "", "app": "instagram", "form_key": uuid.uuid4(), **changes}
    return services.ask(item=item, size=item.sizes.first(), asked=Decimal(asked), phone=phone, **details)


class AskTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.client.logout()
        self.url = f"/ama-fashion/black-shirt/offer/?size={self.size.pk}&from=snapchat"

    def send(self, **changes):
        data = {"asked": "150", "name": "Efua Test", "phone": "055 555 0190", "form_key": uuid.uuid4(), **changes}
        return self.client.post(self.url, data)

    def test_asking_gives_a_private_page(self):
        response = self.send()

        offer = PriceRequest.objects.get()
        self.assertRedirects(response, f"/offer/{offer.token}/")
        self.assertEqual((offer.asked, offer.app, offer.status), (150, "snapchat", "waiting"))

    def test_price_must_be_lower_and_real(self):
        for asked in ["200", "300", "0", "-5", "abc", "NaN"]:
            with self.subTest(asked):
                self.assertEqual(self.send(asked=asked).status_code, 200)
        self.assertFalse(PriceRequest.objects.exists())

    def test_vendor_can_turn_bargaining_off(self):
        self.item.can_bargain = False
        self.item.save()

        self.assertRedirects(self.send(), "/ama-fashion/black-shirt/")
        self.assertNotContains(self.client.get("/ama-fashion/black-shirt/"), "better price")
        self.assertFalse(PriceRequest.objects.exists())

    def test_double_tap_sends_one_request(self):
        key = uuid.uuid4()
        self.assertEqual(self.send(form_key=key).url, self.send(form_key=key).url)

    def test_one_phone_cannot_flood_a_vendor(self):
        for _ in range(5):
            self.send()

        self.assertContains(self.send(), "several requests waiting")


class BargainTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.offer = ask(self.item)

    def answer(self, action, **data):
        self.client.post(reverse("offer_answer", args=[self.offer.pk]), {"action": action, **data})
        self.offer.refresh_from_db()

    def buy(self, **changes):
        data = {
            "name": "Efua Test", "phone": "0555550190", "address": "Near school", "payment": "cash",
            "price_shown": "150.00", "form_key": uuid.uuid4(), **changes,
        }  # fmt: skip
        return self.client.post(reverse("offer_checkout", args=[self.offer.token]), data)

    def page(self):
        return self.client.get(self.offer.get_absolute_url())

    def test_accepted_price_makes_an_order_at_that_price(self):
        self.answer("accept")
        self.assertContains(self.page(), "Order at GH₵150")
        self.buy()

        placed = Order.objects.get()
        line = placed.lines.get()
        self.assertEqual((line.price, line.listed_price, line.cost, placed.total), (150, 200, 117, 150))
        self.assertEqual((self.stock(), placed.app), (1, "instagram"))
        self.offer.refresh_from_db()
        self.assertEqual((self.offer.status, self.offer.order), ("ordered", placed))

    def test_agreed_price_works_once(self):
        self.answer("accept")
        self.buy()
        self.buy()

        self.assertEqual(Order.objects.count(), 1)

    def test_agreed_price_is_for_one_item(self):
        self.answer("accept")
        self.buy(quantity="2")

        self.assertEqual(Order.objects.get().lines.get().quantity, 1)

    def test_everyone_else_still_sees_the_normal_price(self):
        self.answer("accept")

        page = self.client.get(self.item.get_absolute_url())
        self.assertContains(page, "GH₵200")
        self.assertNotContains(page, "GH₵150")

    def test_nobody_can_order_before_the_vendor_agrees(self):
        self.buy()
        self.answer("counter", amount="180")
        self.buy()
        self.answer("decline")
        self.buy()

        self.assertFalse(Order.objects.exists())

    def test_customer_accepts_a_suggested_price(self):
        self.answer("counter", amount="180")
        self.assertContains(self.page(), "Accept GH₵180")
        self.client.post(reverse("offer_take", args=[self.offer.token]))
        self.buy(price_shown="180")

        self.assertEqual(Order.objects.get().total, 180)

    def test_suggested_price_must_be_in_between(self):
        for amount in ["150", "200", "10", "", "abc"]:
            self.answer("counter", amount=amount)
            self.assertEqual(self.offer.status, "waiting")

    def test_customer_cannot_accept_for_the_vendor(self):
        self.client.logout()
        self.client.post(reverse("offer_take", args=[self.offer.token]))
        self.answer("accept")

        self.assertEqual(self.offer.status, "waiting")

    def test_price_ends_after_24_hours(self):
        self.answer("accept")
        self.assertGreater(self.offer.expires_at, timezone.now() + timedelta(hours=23))
        PriceRequest.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        self.buy()

        self.assertContains(self.page(), "This price has ended")
        self.assertFalse(Order.objects.exists())

    def test_vendor_can_take_a_price_back(self):
        self.answer("accept")
        self.answer("decline")
        self.buy()

        self.assertFalse(Order.objects.exists())

    def test_answering_twice_keeps_the_first_answer(self):
        self.answer("accept")
        self.answer("counter", amount="180")

        self.assertEqual((self.offer.status, self.offer.answer), ("accepted", 150))

    def test_customer_gets_the_sale_price_if_it_is_lower(self):
        self.answer("accept")
        self.item.price = 140
        self.item.save()

        self.assertContains(self.page(), "Order at GH₵140")

    def test_sold_out_price_cannot_be_used(self):
        self.answer("accept")
        self.item.sizes.update(stock=0)
        self.buy()

        self.assertContains(self.page(), "no longer available")
        self.assertFalse(Order.objects.exists())

    def test_vendor_sees_profit_and_customer_does_not(self):
        self.assertContains(self.client.get(reverse("offers")), "still make GH₵33")
        self.client.logout()
        for text in ["GH₵33", r"\b117\b"]:
            self.assertNotRegex(self.page().content.decode(), text)

    def test_text_from_a_customer_cannot_run_as_code(self):
        PriceRequest.objects.update(name="<script>alert(1)</script>", note="<img src=x>")

        page = self.client.get(reverse("offers"))
        self.assertNotContains(page, "<script>alert(1)")
        self.assertNotContains(page, "<img src=x>")


class OfferIsolationTests(OrderTestCase):
    def test_another_vendors_request_gives_a_404(self):
        offer = ask(self.item, name="Amas Customer")
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)

        for action in ["accept", "decline", "counter"]:
            response = self.client.post(reverse("offer_answer", args=[offer.pk]), {"action": action, "amount": "180"})
            self.assertEqual(response.status_code, 404)
        offer.refresh_from_db()
        self.assertEqual(offer.status, "waiting")
        for page in ["offers", "dashboard"]:
            self.assertNotContains(self.client.get(reverse(page)), "Amas Customer")


@override_settings(STORAGES=STORAGES)
class UseOnceTests(TransactionTestCase):
    def test_same_price_used_from_six_phones_at_once(self):
        item = make_item(make_store(), stock=10)
        offer = ask(item)
        services.answer(item.store, offer.pk, "accept")
        start, results = threading.Barrier(6), []

        def buy():
            try:
                start.wait(timeout=10)
                order(type(item).objects.get(pk=item.pk), offer=offer, price_shown=Decimal(150))
                results.append("bought")
            except CannotOrder:
                results.append("refused")
            finally:
                connection.close()

        phones = [threading.Thread(target=buy) for _ in range(6)]
        for phone in phones:
            phone.start()
        for phone in phones:
            phone.join(timeout=20)

        self.assertEqual(sorted(results), ["bought"] + ["refused"] * 5)
        self.assertEqual(item.sizes.get().stock, 9)
