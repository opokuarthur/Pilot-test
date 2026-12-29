import re

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase
from django.urls import reverse

User = get_user_model()
PASSWORD = "a-long-password"


class SignUpTests(TestCase):
    def sign_up(self, email="Ama@Example.com", again=PASSWORD):
        return self.client.post(reverse("signup"), {"email": email, "password1": PASSWORD, "password2": again})

    def test_sign_up_logs_in_and_asks_for_the_shop(self):
        self.assertRedirects(self.sign_up(), reverse("store_create"))
        self.assertTrue(User.objects.filter(email="ama@example.com").exists())

    def test_email_can_only_be_used_once(self):
        User.objects.create_user("ama@example.com", PASSWORD)

        self.assertContains(self.sign_up(), "already has an account")
        self.assertEqual(User.objects.count(), 1)

    def test_nobody_can_sign_up_as_an_admin(self):
        self.client.post(
            reverse("signup"),
            {"email": "x@example.com", "password1": PASSWORD, "password2": PASSWORD, "is_staff": "on", "is_superuser": "on"},
        )

        user = User.objects.get()
        self.assertFalse(user.is_staff or user.is_superuser)

    def test_passwords_must_match(self):
        self.sign_up(again="different-password")

        self.assertFalse(User.objects.exists())


class LoginTests(TestCase):
    def setUp(self):
        User.objects.create_user("ama@example.com", PASSWORD)

    def log_in(self, password=PASSWORD, next=""):
        return self.client.post(reverse("login"), {"username": "AMA@example.com", "password": password, "next": next})

    def test_login(self):
        self.assertRedirects(self.log_in(), reverse("dashboard"), fetch_redirect_response=False)

    def test_wrong_password(self):
        # The apostrophe is escaped in HTML, so we look for part of the message.
        self.assertContains(self.log_in("wrong"), "match. Please try again.")

    def test_login_never_sends_people_to_another_site(self):
        response = self.log_in(next="https://evil.example.com/")

        self.assertRedirects(response, reverse("dashboard"), fetch_redirect_response=False)

    def test_reset_link_changes_the_password_once(self):
        self.client.post(reverse("password_reset"), {"email": "ama@example.com"})
        link = re.search(r"/reset/\S+", mail.outbox[0].body)[0]

        form_page = self.client.get(link, follow=True)
        new = {"new_password1": "another-long-password", "new_password2": "another-long-password"}
        self.assertRedirects(self.client.post(form_page.request["PATH_INFO"], new), reverse("password_reset_complete"))

        self.assertTrue(User.objects.get().check_password("another-long-password"))
        self.assertContains(self.client.get(link), "already used")

    def test_reset_does_not_reveal_who_has_an_account(self):
        response = self.client.post(reverse("password_reset"), {"email": "nobody@example.com"})

        self.assertRedirects(response, reverse("password_reset_done"))
        self.assertEqual(mail.outbox, [])
