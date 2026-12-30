from django.test import Client
from django.urls import reverse

from orders.models import Order, Review
from stores.models import Store
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class ReviewTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.buyer = Client()
        self.order = order(self.item, name="Efua Secretsurname")
        self.finish()

    def finish(self, status="completed", **fields):
        Order.objects.filter(pk=self.order.pk).update(status=status, **fields)

    def send(self, client=None, **data):
        url = reverse("order_review", args=[self.order.token])
        return (client or self.buyer).post(url, {"stars": "4", "words": "Lovely <b>cloth</b>", **data}, follow=True)

    def test_a_review_shows_everywhere_with_only_a_first_name(self):
        self.assertContains(self.buyer.get(self.order.get_absolute_url()), "Send my review")
        self.assertContains(self.send(), "Your review")

        for page in ["/ama-fashion/", "/ama-fashion/black-shirt/"]:
            response = Client().get(page)
            self.assertContains(response, "<b>4.0</b>")
            self.assertContains(response, "Lovely &lt;b&gt;cloth")
            self.assertContains(response, "Efua")
            self.assertNotContains(response, "Secretsurname")
        self.assertContains(self.client.get(reverse("dashboard")), "Your reviews")

    def test_only_finished_real_orders(self):
        for changes in [{"status": "new"}, {"status": "on_the_way"}, {"status": "cancelled"}, {"by_hand": True}]:
            with self.subTest(changes):
                self.finish(**{"status": "completed", "by_hand": False, **changes})
                self.assertNotContains(self.send(), "Your review")
                self.assertNotContains(self.buyer.get(self.order.get_absolute_url()), "Send my review")
        self.assertFalse(Review.objects.exists())

    def test_vendor_cannot_review_their_own_shop(self):
        preview = Client()
        preview.get("/ama-fashion/?from=preview")
        for client in (self.client, preview):
            self.assertContains(self.send(client), "review your own shop")
        self.assertFalse(Review.objects.exists())

    def test_stars_are_checked(self):
        for stars in ["", "0", "6", "x"]:
            self.assertContains(self.send(stars=stars), 'class="errorlist"')
        self.send(words="x" * 401)
        self.assertFalse(Review.objects.exists())

    def test_one_review_for_each_order(self):
        self.send()
        self.send(stars="1")
        self.assertEqual(Review.objects.get().stars, 1)

    def test_a_hidden_review_does_not_count(self):
        self.send()
        Review.objects.update(is_hidden=True)
        self.assertNotContains(Client().get("/ama-fashion/"), "Lovely")
        self.assertNotContains(Client().get("/ama-fashion/"), 'class="rating"')

    def test_reviews_stay_with_their_shop(self):
        self.send()
        make_store("Kofi Wear", "kofi@example.com")
        self.assertNotContains(Client().get("/kofi-wear/"), "Lovely")
        self.client.force_login(Store.objects.get(slug="kofi-wear").owner)
        self.assertNotContains(self.client.get(reverse("dashboard")), "Lovely")
