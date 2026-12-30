from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounts import confirm
from orders.tests.helpers import OrderTestCase, order

User = get_user_model()
PASSWORD = "a-long-password"


@override_settings(VENDOR_URL="https://sell.example.com")
class ConfirmTests(TestCase):
    def sign_up(self, email="Ama@example.com"):
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(reverse("signup"), {"email": email, "password1": PASSWORD, "password2": PASSWORD})
        return User.objects.get(email=email.lower())

    def link(self, number=-1):
        (link,) = [word for word in mail.outbox[number].body.split() if word.startswith("https://sell.example.com/")]
        return link.removeprefix("https://sell.example.com")

    def is_confirmed(self, user):
        user.refresh_from_db()
        return bool(user.email_confirmed_at)

    def test_signing_up_sends_a_link_and_the_button_confirms(self):
        user = self.sign_up()
        self.assertEqual(mail.outbox[0].to, ["ama@example.com"])
        browser = Client()  # They may open it on another phone, where they aren't logged in.

        self.assertContains(browser.get(self.link()), "Is this your email?")
        self.assertFalse(self.is_confirmed(user))  # An email service that opens links changes nothing.
        self.assertContains(browser.post(self.link()), "Your email is confirmed")
        self.assertTrue(self.is_confirmed(user))
        self.assertContains(browser.get(self.link()), "Your email is confirmed")
        self.assertNotIn("_auth_user_id", browser.session)  # The link never logs anyone in.

    def test_wrong_and_old_links(self):
        user = self.sign_up()
        link = self.link()
        for bad in [link[:-3] + "x/", "/account/email/confirm/nonsense/"]:
            self.assertContains(self.client.post(bad), "doesn&#x27;t work any more".replace("&#x27;", "'"))
        with mock.patch("django.core.signing.time.time", return_value=(timezone.now() + timedelta(days=4)).timestamp()):
            self.assertContains(self.client.post(link), "doesn't work any more")
        self.assertFalse(self.is_confirmed(user))

    def test_someone_can_still_sign_up_when_email_is_down(self):
        with mock.patch("accounts.confirm.send_mail", side_effect=OSError), self.assertLogs("django", "ERROR"):
            self.sign_up()
        self.assertEqual(self.client.get(reverse("store_create")).status_code, 200)

    def test_fixing_a_typing_mistake(self):
        user = self.sign_up("ama@exmaple.com")
        old_link = self.link()
        User.objects.create_user("taken@example.com", PASSWORD)
        for email, password, problem in [
            ("ama@example.com", "wrong", "isn&#x27;t your password"), ("Taken@example.com", PASSWORD, "already has an account"),
        ]:  # fmt: skip
            page = self.client.post(reverse("email_change"), {"email": email, "password": password})
            self.assertContains(page, problem)
            self.assertContains(page, "It's ama@exmaple.com now")

        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(reverse("email_change"), {"email": "Ama@example.com", "password": PASSWORD})
        user.refresh_from_db()
        self.assertEqual((user.email, mail.outbox[-1].to), ("ama@example.com", ["ama@example.com"]))
        self.assertTrue(user.check_password(PASSWORD))
        self.client.post(old_link)
        self.assertFalse(self.is_confirmed(user))
        self.client.post(self.link())
        self.assertTrue(self.is_confirmed(user))

        self.client.post(reverse("email_change"), {"email": "thief@example.com", "password": PASSWORD})
        user.refresh_from_db()
        self.assertEqual(user.email, "ama@example.com")  # Not once it's confirmed.

    def test_asking_again_has_a_limit(self):
        self.sign_up()
        for _ in range(4):
            with self.captureOnCommitCallbacks(execute=True):
                self.client.post(reverse("email_send"))
        self.assertEqual(len(mail.outbox), 3)

    def test_a_password_reset_proves_it_too(self):
        user = self.sign_up()
        self.client.post(reverse("password_reset"), {"email": user.email})
        link = next(word for word in mail.outbox[-1].body.split() if "/reset/" in word)
        page = self.client.get(link, follow=True).redirect_chain[-1][0]
        self.client.post(page, {"new_password1": "another-long-one", "new_password2": "another-long-one"})
        self.assertTrue(self.is_confirmed(user))


class AlertsNeedAConfirmedEmailTests(OrderTestCase):
    def test_no_alerts_until_then(self):
        owner = self.store.owner
        User.objects.update(email_confirmed_at=None)
        self.store.refresh_from_db()
        self.item.refresh_from_db()
        with self.captureOnCommitCallbacks(execute=True):
            order(self.item)
        self.assertEqual(mail.outbox, [])
        self.assertContains(self.client.get(reverse("dashboard")), "Confirm your email")
        self.assertContains(self.client.get(reverse("store_edit")), "once you&#x27;ve confirmed it")

        self.client.post(confirm.make_link(User.objects.get(pk=owner.pk)).removeprefix("http://localhost:8000"))
        self.item.refresh_from_db()
        with self.captureOnCommitCallbacks(execute=True):
            order(self.item)
        self.assertEqual(len(mail.outbox), 1)
        self.assertNotContains(self.client.get(reverse("dashboard")), "Confirm your email")
