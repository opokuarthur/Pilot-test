"""
The most important tests in the project: one vendor must never reach another.

Every new vendor page gets a test here.
"""

from catalog import urls as catalog_urls
from offers import urls as offer_urls
from orders import urls as order_urls
from django.test import TestCase
from django.urls import reverse

from stores.models import DeliveryZone
from stores import urls as store_urls

from .test_store import make_store


class IsolationTests(TestCase):
    def setUp(self):
        self.ama = make_store("Ama Fashion", "ama@example.com")
        self.kofi = make_store("Kofi Wear", "kofi@example.com")
        self.amas_zone = self.ama.zones.create(name="East Legon", fee=30)
        self.client.force_login(self.kofi.owner)

    def test_vendor_sees_only_their_own_store(self):
        for page in ["dashboard", "store_edit"]:
            response = self.client.get(reverse(page))
            self.assertContains(response, "Kofi Wear")
            self.assertNotContains(response, "Ama Fashion")
            self.assertNotContains(response, "East Legon")

    def test_saving_changes_only_their_own_store(self):
        self.client.post(reverse("store_edit"), {"name": "Changed", "whatsapp": "0555550142", "id": self.ama.pk})

        self.ama.refresh_from_db()
        self.assertEqual(self.ama.name, "Ama Fashion")

    def test_vendor_cannot_open_or_change_another_vendors_zone(self):
        url = reverse("zone_edit", args=[self.amas_zone.pk])

        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.post(url, {"name": "Hacked", "fee": "0"}).status_code, 404)
        self.amas_zone.refresh_from_db()
        self.assertEqual(self.amas_zone.name, "East Legon")

    def test_vendor_cannot_remove_another_vendors_zone(self):
        response = self.client.post(reverse("zone_delete", args=[self.amas_zone.pk]))

        self.assertEqual(response.status_code, 404)
        self.assertTrue(DeliveryZone.objects.filter(pk=self.amas_zone.pk).exists())

    def test_vendor_can_change_and_remove_their_own_zone(self):
        zone = self.kofi.zones.create(name="Osu", fee=20)

        self.client.post(reverse("zone_edit", args=[zone.pk]), {"name": "Osu", "fee": "25"})
        zone.refresh_from_db()
        self.assertEqual(zone.fee, 25)

        self.client.get(reverse("zone_delete", args=[zone.pk]))  # Opening a link must not delete anything.
        self.assertTrue(self.kofi.zones.exists())
        self.client.post(reverse("zone_delete", args=[zone.pk]))
        self.assertFalse(self.kofi.zones.exists())

    def test_two_vendors_can_use_the_same_area_name(self):
        self.client.post(reverse("zone_add"), {"name": "East Legon", "fee": "40"})

        self.assertEqual(self.kofi.zones.get().fee, 40)

    def test_every_dashboard_page_needs_a_login(self):
        """Loops over all dashboard URLs, so a new page can't be forgotten."""
        self.client.logout()
        for pattern in store_urls.urlpatterns + catalog_urls.urlpatterns + order_urls.urlpatterns + offer_urls.urlpatterns:
            args = [self.amas_zone.pk] if "<int:" in str(pattern.pattern) else []
            url = reverse(pattern.name, args=args)
            with self.subTest(url):
                self.assertRedirects(self.client.post(url), f"/login/?next={url}")
