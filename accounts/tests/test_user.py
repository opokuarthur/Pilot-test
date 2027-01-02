from django.contrib.auth import authenticate, get_user_model
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse

from config.tests.test_prelaunch import owner_browser

User = get_user_model()


class UserTests(TestCase):
    def test_password_is_stored_as_a_hash(self):
        user = User.objects.create_user("ama@example.com", "a-long-password")

        self.assertNotIn("a-long-password", user.password)
        self.assertTrue(user.check_password("a-long-password"))

    def test_new_user_has_no_admin_rights(self):
        user = User.objects.create_user("ama@example.com", "a-long-password")

        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_email_is_required(self):
        with self.assertRaises(ValueError):
            User.objects.create_user("  ", "a-long-password")

    def test_same_email_with_capitals_cannot_register_twice(self):
        User.objects.create_user("ama@example.com", "a-long-password")

        with self.assertRaises(IntegrityError):
            User.objects.create_user("Ama@Example.com", "another-password")

    def test_login_ignores_capitals_in_the_email(self):
        user = User.objects.create_user("ama@example.com", "a-long-password")

        self.assertEqual(authenticate(username="AMA@example.com", password="a-long-password"), user)
        self.assertIsNone(authenticate(username="ama@example.com", password="wrong"))


class AdminTests(TestCase):
    def test_superuser_can_add_a_user(self):
        self.client = owner_browser()

        response = self.client.post(
            reverse("admin:accounts_user_add"),
            {
                "email": "Kofi@example.com",
                "usable_password": "true",
                "password1": "a-long-password",
                "password2": "a-long-password",
            },
        )

        self.assertEqual(response.status_code, 302)
        self.assertTrue(User.objects.filter(email="kofi@example.com").exists())

    def test_normal_user_cannot_open_the_admin(self):
        self.client.force_login(User.objects.create_user("ama@example.com", "a-long-password"))

        response = self.client.get(reverse("admin:index"))

        self.assertRedirects(response, "/admin/login/?next=/admin/")


class HomePageTests(TestCase):
    def test_home_page_loads(self):
        response = self.client.get(reverse("home"))
        self.assertContains(response, "Put a link")
        self.assertContains(response, "Your own catalog, behind one link")
