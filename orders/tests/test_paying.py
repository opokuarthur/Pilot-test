"""Paying by Mobile Money before delivery: the customer says so, and only the vendor confirms it."""

import uuid

from django.core import mail
from django.test import Client
from django.urls import reverse

from orders import reports
from orders.models import Order

from .helpers import OrderTestCase, order


class PayingTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.store.momo_network, self.store.momo_number, self.store.momo_name = "mtn", "+233555550142", "Ama Test"
        self.store.save()
        self.order = order(self.item, payment="momo")
        self.customer = Client()
        self.page = self.order.get_absolute_url()

    def say_paid(self, **data):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.customer.post(reverse("order_say_paid", args=[self.order.token]), data)
        self.order.refresh_from_db()
        return response

    def answer(self, paid):
        self.client.post(reverse("order_paid", args=[self.order.number]), {"paid": paid})
        self.order.refresh_from_db()

    def test_customer_sees_where_to_pay_and_says_when_they_have(self):
        page = self.customer.get(self.page)
        for text in ["055 555 0142", "Ama Test", "Send GH₵200", "I've sent the money"]:
            self.assertContains(page, text)

        self.assertRedirects(self.say_paid(paid_from="Efua  T"), self.page)

        self.assertEqual((self.order.claim, self.order.paid_from, self.order.is_paid), ("sent", "Efua T", False))
        page = self.customer.get(self.page)
        self.assertContains(page, "is checking your payment")
        self.assertNotContains(page, "I've sent the money")

    def test_vendor_is_told_everywhere_and_confirms(self):
        mail.outbox.clear()
        self.say_paid(paid_from="Efua T")
        self.say_paid()  # A double tap.

        (email,) = mail.outbox
        self.assertIn("Payment to check: order 1001", email.subject)
        self.assertNotIn("Efua", email.body + email.alternatives[0].content)
        self.assertContains(self.client.get(reverse("dashboard")), "payment to check")
        self.assertContains(self.client.get(reverse("orders") + "?show=payments"), "Check payment")
        self.assertContains(self.client.get(reverse("order_detail", args=[1001])), "Efua T")

        self.answer("yes")

        self.assertEqual((self.order.is_paid, self.order.claim), (True, ""))
        self.assertContains(self.customer.get(self.page), "Paid. Thank you.")
        self.assertNotContains(self.client.get(reverse("dashboard")), "payment to check")

    def test_a_claim_is_not_money(self):
        Order.objects.update(status="confirmed")
        before = reports.owed(self.store)
        self.say_paid()
        self.assertEqual(reports.owed(self.store), before)

    def test_it_has_not_come(self):
        self.say_paid()
        self.answer("missing")
        self.assertEqual((self.order.is_paid, self.order.claim), (False, "missing"))
        self.assertContains(self.customer.get(self.page), "isn't there yet")

        self.say_paid()
        self.assertEqual(self.order.claim, "sent")

    def test_an_old_page_cannot_undo_a_confirmed_payment(self):
        self.say_paid()
        self.answer("yes")
        self.answer("missing")
        self.assertTrue(self.order.is_paid)

    def test_nothing_to_claim(self):
        for changes in [{"is_paid": True}, {"status": "cancelled"}, {"status": "returned"}]:
            with self.subTest(changes):
                Order.objects.update(**{"is_paid": False, "status": "new", **changes})
                self.say_paid()
                self.assertEqual(self.order.claim, "")
        Order.objects.update(is_paid=False, status="new")
        self.store.momo_number = ""
        self.store.save()
        self.say_paid()
        self.assertEqual(self.order.claim, "")

    def test_someone_who_chose_cash_can_pay_first(self):
        Order.objects.update(payment="cash")
        self.assertContains(self.customer.get(self.page), "Pay now by Mobile Money instead")
        self.say_paid()
        self.assertEqual((self.order.payment, self.order.claim), ("momo", "sent"))

    def test_only_with_the_private_link_and_a_real_form(self):
        self.assertEqual(self.customer.get(reverse("order_say_paid", args=[self.order.token])).status_code, 405)
        self.assertEqual(self.customer.post(reverse("order_say_paid", args=["x" * 20])).status_code, 404)
        strict = Client(enforce_csrf_checks=True)
        self.assertEqual(strict.post(reverse("order_say_paid", args=[self.order.token])).status_code, 403)

    def test_text_from_the_customer_cannot_run_as_code(self):
        self.say_paid(paid_from="<script>alert(1)</script>\0")
        self.assertNotContains(self.client.get(reverse("order_detail", args=[1001])), "<script>alert(1)")

    def test_shop_that_takes_payment_first_refuses_cash(self):
        self.store.momo_only = True
        self.store.save()
        url = f"/ama-fashion/black-shirt/order/?size={self.size.pk}"
        self.assertNotContains(self.customer.get(url), "Cash on delivery")
        data = {
            "quantity": 1, "name": "Efua", "phone": "0555550199", "address": "Osu", "payment": "cash",
            "price_shown": "200.00", "form_key": uuid.uuid4(),
        }  # fmt: skip
        self.assertEqual(self.customer.post(url, data).status_code, 200)
        self.assertEqual(Order.objects.count(), 1)

    def test_payment_first_needs_mobile_money(self):
        details = {"name": "Ama Fashion", "whatsapp": "0555550142", "momo_only": "on"}
        page = self.client.post(reverse("store_edit"), details)
        self.assertContains(page, "Add your Mobile Money details first")
