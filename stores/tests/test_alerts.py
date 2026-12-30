import json
import uuid
from io import BytesIO
from unittest import mock
from urllib.error import HTTPError, URLError

from django.core import mail
from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from offers.services import ask
from orders.models import Order
from orders.services import CannotOrder
from orders.tests.helpers import OrderTestCase, order
from stores import alerts
from stores.tests.test_store import make_store


@override_settings(VENDOR_URL="https://sell.example.com")
class AlertTests(OrderTestCase):
    def order(self, **changes):
        with self.captureOnCommitCallbacks(execute=True):
            return order(self.item, **changes)

    def ask(self, **changes):
        details = {
            "form_key": uuid.uuid4(), "name": "Efua Test", "phone": "+233555550190", "asked": 150, "note": "Please",
            "app": "instagram", **changes,
        }  # fmt: skip
        with self.captureOnCommitCallbacks(execute=True):
            return ask(item=self.item, size=self.size, **details)

    def test_new_order(self):
        make_store("Kofi Wear", "kofi@example.com")
        self.order(quantity=2)

        (email,) = mail.outbox
        self.assertEqual(email.to, [self.store.owner.email])
        self.assertEqual(email.subject, "New order: Black Shirt, GH₵400")
        for text in (email.body, email.alternatives[0].content):
            self.assertIn("https://sell.example.com/dashboard/orders/1001/", text)
            for private in ["Efua", "555550190", "Near the school", "117"]:
                self.assertNotIn(private, text)

    def test_price_request(self):
        self.ask()

        (email,) = mail.outbox
        self.assertEqual(email.subject, "Price request: Black Shirt, GH₵150")
        self.assertIn("https://sell.example.com" + reverse("offers"), email.body)
        self.assertNotIn("Efua", email.body + email.alternatives[0].content)

    def test_one_email_for_a_double_tap(self):
        key = uuid.uuid4()
        for _ in range(2):
            self.order(form_key=key)
            self.ask(form_key=key)
        self.assertEqual(len(mail.outbox), 2)

    def test_nothing_for_an_order_that_fails(self):
        with self.assertRaises(CannotOrder):
            self.order(quantity=3)
        self.assertEqual(mail.outbox, [])

    def test_vendor_can_turn_them_off(self):
        self.assertContains(self.client.get(reverse("store_edit")), f"We send them to {self.store.owner.email}")
        self.client.post(reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142"})
        self.item.store.refresh_from_db()
        self.assertFalse(self.item.store.email_alerts)

        self.order()
        self.assertEqual(mail.outbox, [])

    def test_a_flood_of_fake_orders_stops_sending(self):
        with mock.patch.object(alerts, "MAX_AN_HOUR", 1):
            self.order()
            self.ask()
        self.assertEqual(len(mail.outbox), 1)

    def test_names_cannot_break_the_email(self):
        self.item.name = "Tee <b>&\r\nBcc: x@example.com"
        self.item.save()
        self.order()

        (email,) = mail.outbox
        self.assertNotIn("\n", email.subject)
        self.assertIn("Tee <b>&", email.body)
        self.assertIn("Tee &lt;b&gt;&amp;", email.alternatives[0].content)

    @override_settings(EMAIL_BACKEND="config.email.BrevoBackend", BREVO_API_KEY="k")
    def test_an_email_problem_never_costs_an_order(self):
        with mock.patch("config.email.urlopen", side_effect=URLError("down")), self.assertLogs("config.email", "ERROR"):
            self.order()
        with mock.patch.object(alerts, "render_to_string", side_effect=ValueError):
            with self.assertLogs("django.test", "ERROR"):
                self.order()
        self.assertEqual(Order.objects.count(), 2)


@override_settings(EMAIL_BACKEND="config.email.BrevoBackend", BREVO_API_KEY="secret-key")
class BrevoTests(SimpleTestCase):
    def send(self, **options):
        return mail.send_mail("Hi", "Text", "TapnBuy <hello@example.com>", ["ama@example.com"], **options)

    def test_what_we_send(self):
        with mock.patch("config.email.urlopen") as urlopen:
            self.assertEqual(self.send(html_message="<p>Text</p>"), 1)

        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.brevo.com/v3/smtp/email")
        self.assertEqual(request.get_header("Api-key"), "secret-key")
        expected = {
            "sender": {"name": "TapnBuy", "email": "hello@example.com"}, "to": [{"email": "ama@example.com"}],
            "subject": "Hi", "textContent": "Text", "htmlContent": "<p>Text</p>",
        }  # fmt: skip
        self.assertEqual(json.loads(request.data), expected)

    def test_logs_say_why_but_not_who(self):
        def refuse(*args, **kwargs):
            raise HTTPError("https://api.brevo.com", 401, "Unauthorized", {}, BytesIO(b'{"message": "Key not found"}'))

        with mock.patch("config.email.urlopen", side_effect=refuse):
            with self.assertLogs("config.email", "ERROR") as logs:
                self.assertEqual(self.send(fail_silently=True), 0)
                self.assertRaises(HTTPError, self.send)
        self.assertIn("Key not found", logs.output[0])
        self.assertNotIn("ama@example.com", logs.output[0])
        self.assertNotIn("secret-key", logs.output[0])
