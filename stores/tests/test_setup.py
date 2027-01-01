from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse

from catalog.tests.helpers import make_photo
from stores.models import Store

from .test_store import make_store


class SetupTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("new@example.com", "a-long-password")
        self.client.force_login(self.user)

    def create(self, **changes):
        return self.client.post(reverse("store_create"), {"name": "Kofi Wear", "whatsapp": "0555550143", **changes})

    def check(self, **data):
        return self.client.post(reverse("store_check"), data)

    @override_settings(EXPLORE=True)
    def test_the_steps_together_make_the_shop(self):
        self.create(sells="shoes", tagline="Clean trainers", logo=make_photo(), is_listed="on", email_alerts="on")

        store = Store.objects.get()
        self.assertEqual((store.sells, store.tagline, store.look), ("shoes", "Clean trainers", "adum"))
        self.assertTrue(store.logo and store.is_listed and store.email_alerts)
        self.assertContains(self.client.get(reverse("item_add")), '<option value="shoes" selected>')

    def test_a_chosen_theme_beats_the_suggested_one(self):
        self.client.get(reverse("theme_use", args=["osu"]))
        self.create(sells="shoes")
        self.assertEqual(Store.objects.get().look, "osu")

    @override_settings(EXPLORE=True)
    def test_every_question_belongs_to_one_step(self):
        form = self.client.get(reverse("store_create")).context["form"]
        self.assertCountEqual([name for names in form.STEPS for name in names], form.fields)

    def test_mistakes_open_their_own_step(self):
        self.assertContains(self.create(instagram="@kofi"), 'data-first="1"')
        self.assertContains(self.create(momo_number="0555550143"), 'data-first="2"')
        self.assertContains(self.create(logo=SimpleUploadedFile("logo.jpg", b"not a photo")), 'data-first="0"')
        self.assertFalse(Store.objects.exists())

    def test_checking_a_step_saves_nothing(self):
        make_store("Kofi Wear", "kofi@example.com")
        answer = self.check(name="Kofi Wear", instagram="@kofi").json()

        self.assertEqual(answer["address"], "testserver/kofi-wear-2")
        self.assertIn("not your username", answer["errors"]["instagram"][0])
        self.assertNotIn("name", answer["errors"])
        self.assertEqual(Store.objects.count(), 1)

    def test_checking_without_a_name(self):
        answer = self.check(name=" ").json()
        self.assertEqual(answer["address"], "")
        self.assertIn("name", answer["errors"])
