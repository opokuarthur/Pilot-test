from django.contrib.auth import get_user_model
from django.contrib.staticfiles import finders
from django.test import Client, TestCase, override_settings

from config.sites import SHARED_PAGES

from .test_sites import ADDRESSES


class FrontPageTests(TestCase):
    def test_every_page_in_the_menu_opens_on_both_sites(self):
        for site in ["vendor", "customer"]:
            with override_settings(SITE=site, EXPLORE=True, **ADDRESSES):
                for page in SHARED_PAGES - {"home", "photo", "theme_page", "sample_shop", "sample_item"}:
                    self.assertEqual(self.client.get(f"/{page}/").status_code, 200, page)
                front = self.client.get("/")
                self.assertContains(front, 'href="https://shop.example.com/shops/"')
                self.assertContains(front, 'href="https://sell.example.com/signup/"')

    def test_the_video_is_on_the_front_page_of_both_sites(self):
        for site in ["vendor", "customer"]:
            with override_settings(SITE=site, **ADDRESSES):
                self.assertContains(self.client.get("/"), "video/how-it-works")
        for kind in ["mp4", "webp", "vtt"]:
            self.assertTrue(finders.find(f"video/how-it-works.{kind}"), kind)

    def test_movement_is_only_on_the_front_page(self):
        self.assertContains(self.client.get("/"), "js/vendor/gsap.min.js")
        self.assertTrue(finders.find("js/vendor/gsap.min.js"))
        for page in ["/login/", "/help/", "/themes/osu/"]:
            self.assertNotContains(self.client.get(page), "gsap")

    def test_email_typed_on_the_front_page_is_filled_in(self):
        # The customer site is another address, so the usual form check can't apply.
        response = Client(enforce_csrf_checks=True).post("/start/", {"email": 'ama@example.com"><script>'})

        self.assertContains(response, "ama@example.com&quot;&gt;&lt;script&gt;")
        self.assertFalse(get_user_model().objects.exists())

    def test_contact_details_show_once_they_are_set(self):
        self.assertContains(self.client.get("/contact/"), "will be here soon")
        with override_settings(CONTACT_EMAIL="hello@example.com"):
            self.assertContains(self.client.get("/contact/"), "mailto:hello@example.com")
