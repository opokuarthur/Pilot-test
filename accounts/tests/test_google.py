import base64
import io
import json
import time
from unittest import mock
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from stores.models import Store

User = get_user_model()
PASSWORD = "a-long-password"
ON = override_settings(GOOGLE_CLIENT_ID="our-app", GOOGLE_CLIENT_SECRET="hush", EMAIL_READY=True)


@ON
class GoogleTests(TestCase):
    """Google itself is played by these tests: nothing here goes online."""

    def start(self, browser=None, where=""):
        answer = (browser or self.client).get(reverse("google_start"), {"next": where} if where else {})
        return {key: value[0] for key, value in parse_qs(urlsplit(answer["Location"]).query).items()}

    def back(self, asked, browser=None, state=None, **changes):
        note = {
            "iss": "https://accounts.google.com", "aud": "our-app", "exp": time.time() + 3600, "nonce": asked["nonce"],
            "sub": "1001", "email": "Ama@gmail.com", "email_verified": True, **changes,
        }  # fmt: skip
        middle = base64.urlsafe_b64encode(json.dumps(note).encode()).rstrip(b"=").decode()
        answer = io.BytesIO(json.dumps({"id_token": f"head.{middle}.signature"}).encode())
        with (
            mock.patch("accounts.google.urlopen", return_value=answer) as self.sent,
            self.captureOnCommitCallbacks(execute=True),
        ):
            return (browser or self.client).get(
                reverse("google_back"), {"state": state or asked["state"], "code": "one-time"}, follow=True
            )

    def who(self, browser=None):
        return (browser or self.client).session.get("_auth_user_id")

    def refused(self, page, words):
        self.assertContains(page, words)
        self.assertIsNone(self.who())
        self.assertFalse(User.objects.exists())

    def test_signing_up(self):
        asked = self.start()
        self.assertEqual((asked["client_id"], asked["scope"]), ("our-app", "openid email"))
        self.assertEqual(asked["redirect_uri"], "http://testserver/google/back/")
        page = self.back(asked)

        self.assertEqual(page.redirect_chain[-1][0], reverse("store_create"))
        user = User.objects.get()
        self.assertEqual((user.email, user.google_id), ("ama@gmail.com", "1001"))
        self.assertTrue(user.email_confirmed_at)  # Google runs Gmail, so there's no code to type.
        self.assertFalse(user.has_usable_password())
        self.assertEqual(mail.outbox, [])
        sent = parse_qs(self.sent.call_args.args[0].data.decode())
        self.assertEqual(self.sent.call_args.args[0].full_url, "https://oauth2.googleapis.com/token")
        self.assertEqual((sent["code"], sent["client_secret"]), (["one-time"], ["hush"]))
        self.assertTrue(sent["code_verifier"][0])

    def test_logging_in_again_follows_the_person_and_not_the_address(self):
        self.back(self.start())
        other = Client()
        self.back(self.start(other), other, email="new-name@gmail.com")
        self.assertEqual(self.who(other), str(User.objects.get().pk))
        # Someone else who was given the old address gets nothing.
        thief = Client()
        self.assertContains(self.back(self.start(thief), thief, sub="2002"), "already has an account")
        self.assertIsNone(self.who(thief))

    def test_notes_we_must_not_believe(self):
        for changes in [
            {"aud": "another-app"}, {"iss": "https://evil.example.com"}, {"exp": time.time() - 1}, {"nonce": "old"},
            {"sub": ""}, {"email": ""}, {"nonce": None},
        ]:  # fmt: skip
            with self.subTest(changes), self.assertLogs("accounts.google", "ERROR"):
                self.refused(self.back(self.start(), **changes), "That didn&#x27;t work")
        self.refused(self.back(self.start(), email_verified=False), "hasn&#x27;t checked")

    def test_only_the_browser_that_asked_can_finish_and_only_once(self):
        asked = self.start()
        self.refused(self.back(asked, Client()), "")
        self.refused(self.back(asked, state="wrong"), "That didn&#x27;t work")
        self.refused(self.back(asked), "took too long")  # The wrong try used it up.
        self.assertFalse(self.sent.called)

    def test_saying_no_or_google_being_down(self):
        asked = self.start()
        page = self.client.get(reverse("google_back"), {"state": asked["state"], "error": "access_denied"}, follow=True)
        self.refused(page, "You didn&#x27;t finish with Google")
        for problem in [TimeoutError(), HTTPError("", 400, "", {}, io.BytesIO(b"{}"))]:
            asked = self.start()
            with (
                mock.patch("accounts.google.urlopen", side_effect=problem),
                self.assertLogs("accounts.google", "ERROR") as logs,
            ):
                page = self.client.get(reverse("google_back"), {"state": asked["state"], "code": "private"}, follow=True)
            self.refused(page, "couldn&#x27;t reach Google")
            self.assertNotIn("private", str(logs.output))

    def test_joining_an_account_they_already_confirmed(self):
        user = User.objects.create_user("ama@gmail.com", PASSWORD)
        user.confirm_email()
        self.back(self.start())
        self.assertEqual(self.who(), str(user.pk))
        user.refresh_from_db()
        self.assertEqual(user.google_id, "1001")
        self.assertTrue(user.check_password(PASSWORD))  # Both ways in keep working.

    def test_a_stranger_who_used_their_address_first_is_thrown_out(self):
        user = User.objects.create_user("ama@gmail.com", PASSWORD)
        Store.objects.create(owner=user, name="Ama Wear", whatsapp="+233555550142")
        stranger = Client()
        self.assertTrue(stranger.login(username="ama@gmail.com", password=PASSWORD))

        self.assertContains(self.back(self.start()), "We&#x27;ve removed that password")
        self.assertEqual(self.who(), str(user.pk))
        self.assertRedirects(stranger.get(reverse("dashboard")), "/login/?next=/dashboard/")
        self.assertFalse(stranger.login(username="ama@gmail.com", password=PASSWORD))

    def test_an_address_google_does_not_run(self):
        """A Google account can be opened with any address, and that address can pass to someone else later."""
        page = self.back(self.start(), email="ama@example.com")
        self.assertContains(page, "We sent 6 numbers to")
        self.assertIsNone(User.objects.get().email_confirmed_at)
        self.assertEqual(mail.outbox[0].to, ["ama@example.com"])

        User.objects.create_user("esi@example.com", PASSWORD)
        other = Client()
        page = self.back(self.start(other), other, sub="3003", email="esi@example.com")
        self.assertContains(page, "already has an account")
        self.assertIsNone(self.who(other))
        # A company that uses Google for its email is different.
        self.back(self.start(other), other, sub="3003", email="esi@example.com", hd="example.com")
        self.assertTrue(self.who(other))

    def test_a_closed_account_stays_closed(self):
        User.objects.create_user("ama@gmail.com", PASSWORD, is_active=False)
        self.assertContains(self.back(self.start()), "This account is closed")
        self.assertIsNone(self.who())

    def test_it_goes_back_to_their_page_but_never_to_another_website(self):
        user = User.objects.create_user("ama@gmail.com", PASSWORD)
        Store.objects.create(owner=user, name="Ama Wear", whatsapp="+233555550142")
        for where, end in [("/dashboard/orders/", "/dashboard/orders/"), ("https://evil.example.com/", "/dashboard/"),
                           ("//evil.example.com", "/dashboard/")]:  # fmt: skip
            browser = Client()
            page = self.back(self.start(browser, where), browser)
            self.assertEqual(page.redirect_chain[-1][0], end)

    def test_choosing_a_password_later(self):
        self.back(self.start())
        self.assertContains(self.client.get(reverse("login_details")), "Email me a link to choose one")
        self.assertRedirects(self.client.get(reverse("password_change")), reverse("login_details"))
        page = self.client.post(reverse("account_delete"), {"password": "x"})
        self.assertContains(page, "Choose a password")
        self.assertTrue(User.objects.exists())

        self.client.post(reverse("password_reset"), {"email": "ama@gmail.com"})
        link = next(word for word in mail.outbox[-1].body.split() if "/reset/" in word)
        page = self.client.get(link, follow=True).redirect_chain[-1][0]
        self.client.post(page, {"new_password1": PASSWORD, "new_password2": PASSWORD})
        self.assertTrue(User.objects.get().check_password(PASSWORD))

    def test_changing_where_the_money_goes_still_needs_a_password(self):
        self.back(self.start())
        store = Store.objects.create(
            owner=User.objects.get(), name="Ama Wear", whatsapp="+233555550142",
            momo_network="mtn", momo_number="+233555550142", momo_name="Ama",
        )  # fmt: skip
        page = self.client.get(reverse("store_edit"))
        self.assertContains(page, "Choose a password")
        self.client.post(reverse("store_edit"), {
            "name": "Ama Wear", "whatsapp": "0555550142", "momo_network": "mtn", "momo_number": "0555550199",
            "momo_name": "Thief", "password": "!",
        })  # fmt: skip
        store.refresh_from_db()
        self.assertEqual(store.momo_name, "Ama")

    def test_the_button(self):
        for page in ["signup", "login"]:
            self.assertContains(self.client.get(reverse(page)), reverse("google_start"))
            for app in ["Mozilla/5.0 (iPhone) Instagram 300.0", "Mozilla/5.0 (Linux; Android 14; SM-A15; wv) Chrome/120"]:
                inside = self.client.get(reverse(page), headers={"user-agent": app})
                self.assertNotContains(inside, reverse("google_start"))
                self.assertContains(inside, "open this page in Chrome or Safari")
        self.assertContains(self.client.get(reverse("login") + "?next=/dashboard/orders/"), "?next=%2Fdashboard%2Forders%2F")

    def test_it_is_off_until_it_is_set_up(self):
        with override_settings(GOOGLE_CLIENT_SECRET=""):
            self.assertNotContains(self.client.get(reverse("signup")), "Google")
            for page in ["google_start", "google_back"]:
                self.assertEqual(self.client.get(reverse(page)).status_code, 404)
