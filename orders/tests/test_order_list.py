from django.urls import reverse

from catalog.tests.helpers import make_item
from orders.models import Order
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class OrderListTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.item.sizes.update(stock=50)
        for number, status in enumerate(Order.Status.values):
            placed = order(self.item, name=f"Buyer {status}", phone=f"+23355555010{number}")
            Order.objects.filter(pk=placed.pk).update(status=status)

    def names(self, **query):
        page = self.client.get(reverse("orders"), query)
        self.assertEqual(page.status_code, 200)
        return {each.name.removeprefix("Buyer ") for each in page.context["page"]}

    def test_each_tab(self):
        self.assertEqual(self.names(show="new"), {"new"})
        self.assertEqual(self.names(show="processing"), {"confirmed", "on_the_way"})
        self.assertEqual(self.names(show="past"), {"completed", "cancelled", "returned"})
        for show in ["", "all", "nonsense"]:
            self.assertEqual(self.names(show=show), set(Order.Status.values))
        page = self.client.get(reverse("orders"))
        self.assertEqual([tab["count"] for tab in page.context["tabs"]], [6, 1, 2, 3])

    def test_search(self):
        self.assertEqual(self.names(q="BUYER CONF"), {"confirmed"})
        self.assertEqual(self.names(q="055 555 0103"), {"completed"})
        self.assertEqual(self.names(q="1001"), {"new"})
        self.assertEqual(len(self.names(q="black shirt")), 6)
        self.assertEqual(self.names(q="black shirt", show="new"), {"new"})
        for nothing in ["zzz", "9" * 80, "%", "²"]:
            self.assertEqual(self.names(q=nothing), set())

    def test_search_never_finds_another_shops_orders(self):
        theirs = make_item(make_store("Kofi Wear", "kofi@example.com"), "Jacket")
        order(theirs, name="Secret Person", phone="+233200000000")
        for words in ["Secret", "Jacket", "0200000000"]:
            self.assertEqual(self.names(q=words), set())

    def test_home_leads_to_each_job(self):
        page = self.client.get(reverse("dashboard"))
        self.assertContains(page, "?show=new")
        self.assertContains(page, "<b>2</b> orders to prepare or deliver")

    def test_customer_sees_now_and_past_apart(self):
        for placed in Order.objects.all():
            self.client.get(placed.get_absolute_url())
        page = self.client.get("/orders/ama-fashion/")
        self.assertEqual((len(page.context["now"]), len(page.context["past"])), (3, 3))
        self.assertContains(page, "In progress")
