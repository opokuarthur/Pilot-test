from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from django.urls import get_resolver, reverse
from django.utils import timezone

from stores.models import RESERVED_SLUGS, DeliveryZone, Store
from stores.phones import clean_phone


def make_store(name="Ama Fashion", email="ama@example.com"):
    owner = get_user_model().objects.create_user(email, "a-long-password", email_confirmed_at=timezone.now())
    return Store.objects.create(owner=owner, name=name, whatsapp="+233555550142")


class PhoneTests(SimpleTestCase):
    def test_same_number_is_saved_the_same_way(self):
        for typed in ["055 555 0142", "0555550142", "233555550142", "+233 55 555 0142"]:
            self.assertEqual(clean_phone(typed), "+233555550142")

    def test_wrong_numbers_are_refused(self):
        for typed in ["", "12345", "05555501423", "+23355555014", "hello"]:
            with self.assertRaises(ValidationError):
                clean_phone(typed)


class SlugTests(TestCase):
    def test_same_name_gets_a_number(self):
        self.assertEqual(make_store().slug, "ama-fashion")
        self.assertEqual(make_store(email="b@example.com").slug, "ama-fashion-2")

    def test_shop_cannot_take_one_of_our_addresses(self):
        self.assertEqual(make_store("Admin").slug, "admin-2")

    def test_name_without_letters_still_works(self):
        self.assertEqual(make_store("👗👗").slug, "my-shop")

    def test_renaming_keeps_the_address(self):
        store = make_store()
        store.name = "Ama Styles"
        store.save()

        self.assertEqual(store.slug, "ama-fashion")

    def test_every_top_level_page_is_reserved(self):
        """Fails if we add a page and forget to reserve its word."""
        words = {route.split("/")[0] for route in _routes(get_resolver().url_patterns)}

        self.assertEqual({w for w in words if w and "<" not in w} - RESERVED_SLUGS, set())


def _routes(patterns, start=""):
    for pattern in patterns:
        route = start + str(pattern.pattern)
        if hasattr(pattern, "url_patterns"):
            yield from _routes(pattern.url_patterns, route)
        else:
            yield route


class StoreSetupTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("new@example.com", "a-long-password")
        self.client.force_login(self.user)

    def test_vendor_without_a_store_is_asked_to_create_one(self):
        self.assertRedirects(self.client.get(reverse("dashboard")), reverse("store_create"))

    def test_new_store_belongs_to_the_person_logged_in(self):
        other = make_store()
        self.client.post(
            reverse("store_create"), {"name": "Kofi Wear", "sells": "shoes", "whatsapp": "0555550143", "owner": other.owner_id}
        )

        self.assertEqual(Store.objects.get(name="Kofi Wear").owner, self.user)

    def test_second_store_is_not_created(self):
        for name in ["First", "Second"]:
            self.client.post(reverse("store_create"), {"name": name, "sells": "shoes", "whatsapp": "0555550143"})

        self.assertEqual(Store.objects.get(owner=self.user).name, "First")


class StoreEditTests(TestCase):
    def setUp(self):
        self.store = make_store()
        self.client.force_login(self.store.owner)

    def save(self, **changes):
        return self.client.post(reverse("store_edit"), {"name": "Ama Fashion", "whatsapp": "0555550142", **changes})

    def test_save_details(self):
        self.save(momo_network="mtn", momo_number="0555550199", momo_name="Ama Test")

        self.store.refresh_from_db()
        self.assertEqual(self.store.momo_number, "+233555550199")

    def test_half_filled_mobile_money_is_refused(self):
        self.assertContains(self.save(momo_number="0555550199"), "Fill in all three")

        self.store.refresh_from_db()
        self.assertEqual(self.store.momo_number, "")

    def test_text_from_a_vendor_cannot_run_as_code(self):
        self.save(name="<script>alert(1)</script>")

        self.assertNotContains(self.client.get(reverse("dashboard")), "<script>alert(1)")

    def test_delivery_fee_cannot_be_negative(self):
        self.client.post(reverse("zone_add"), {"name": "Osu", "fee": "-5"})

        self.assertFalse(DeliveryZone.objects.exists())

    def test_same_area_twice_is_refused(self):
        self.client.post(reverse("zone_add"), {"name": "Osu", "fee": "20"})

        self.assertContains(self.client.post(reverse("zone_add"), {"name": "osu", "fee": "30"}), "already have this area")
