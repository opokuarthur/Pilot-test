from django.urls import reverse

from catalog.tests.helpers import make_item
from orders import reports
from orders.periods import period
from orders.models import Customer, Order
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order

EFUA, YAW = "+233555550190", "+233555550191"


class CustomerTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.item.sizes.update(stock=50)
        self.zone = self.store.zones.create(name="Osu", fee=20)

    def buy(self, status="completed", paid=True, item=None, **details):
        placed = order(item or self.item, zone=self.zone, **details)
        Order.objects.filter(pk=placed.pk).update(status=status, is_paid=paid)
        return placed

    def list(self, **query):
        page = self.client.get(reverse("customers"), query)
        self.assertEqual(page.status_code, 200)
        return [(each.name, each.order_count, each.spent, each.owes) for each in page.context["page"]]

    def test_what_each_customer_bought(self):
        self.buy(phone=EFUA, quantity=2)
        self.buy(phone=EFUA, name="Efua T", status="confirmed", paid=False)
        for status in ["new", "cancelled"]:
            self.buy(phone=EFUA, status=status, paid=False)
        self.buy(phone=YAW, name="Yaw Mensah")

        self.assertEqual(self.list(), [("Yaw Mensah", 1, 200, 0), ("Efua Test", 2, 600, 220)])
        self.assertEqual([row[0] for row in self.list(sort="most")], ["Efua Test", "Yaw Mensah"])
        self.assertEqual([row[0] for row in self.list(sort="owing")], ["Efua Test"])
        self.assertEqual(sum(row[2] for row in self.list()), reports.totals(self.store, period("all"))["sales"])
        self.assertEqual(sum(row[3] for row in self.list()), reports.owed(self.store)["total"])

    def test_returns_are_taken_off(self):
        self.buy(phone=EFUA, quantity=2, paid=False)
        returned = {"was": 0, "can_resell": "yes", "reason": "size"}
        url = reverse("order_return", args=[1001])
        line = Order.objects.get().lines.get()
        self.client.post(url, {**returned, "line": line.pk, "quantity": 1})
        self.assertEqual(self.list(), [("Efua Test", 1, 200, 220)])

        self.client.post(url, {**returned, "line": line.pk, "quantity": 1, "was": 1})
        self.assertEqual(self.list(), [("Efua Test", 0, 0, 0)])
        self.assertEqual(reports.owed(self.store)["total"], 0)

    def test_people_with_only_new_or_cancelled_orders_are_not_listed(self):
        self.buy(status="new")
        self.buy(phone=YAW, status="cancelled")
        self.assertEqual(self.list(), [])
        self.assertContains(self.client.get(reverse("customers")), "No customers yet")
        page = self.client.get(reverse("customer_detail", args=[Customer.objects.get(phone=EFUA).pk]))
        self.assertContains(page, "None yet")

    def test_search(self):
        self.buy(phone=EFUA)
        self.buy(phone=YAW, name="Yaw Mensah")
        for words in ["mensah", "055 555 0191", "+233555550191"]:
            self.assertEqual([row[0] for row in self.list(q=words)], ["Yaw Mensah"])
        for words in ["%", "zzz", "²", "12"]:
            self.assertEqual(self.list(q=words), [])

    def test_customer_page(self):
        self.buy(phone=EFUA)
        self.buy(phone=YAW, name="Yaw Mensah")
        customer = Customer.objects.get(phone=EFUA)
        url = reverse("customer_detail", args=[customer.pk])

        page = self.client.get(url)
        self.assertEqual([each.number for each in page.context["page"]], [1001])
        self.assertContains(page, "https://wa.me/233555550190?text=Hello%20Efua%2C%20this%20is%20Ama%20Fashion.")
        self.assertContains(self.client.get(reverse("order_detail", args=[1001])), url)
        self.assertContains(self.client.get(reverse("orders")), reverse("customers"))

    def test_only_your_own_customers(self):
        other = make_store("Kofi Wear", "kofi@example.com")
        self.buy(phone=EFUA)
        theirs = order(make_item(other, "Jacket"), phone=EFUA, name="Efua At Kofi's")
        Order.objects.filter(pk=theirs.pk).update(status="completed")

        self.assertEqual(self.list(), [("Efua Test", 1, 200, 0)])
        self.assertEqual(self.list(q="kofi"), [])
        url = reverse("customer_detail", args=[theirs.customer.pk])
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.logout()
        for url in [url, reverse("customers")]:
            self.assertRedirects(self.client.get(url), f"{reverse('login')}?next={url}")

    def test_a_missing_name_is_filled_in_later(self):
        Customer.objects.create(store=self.store, phone=EFUA, name="")
        self.buy(phone=EFUA)
        self.buy(phone=EFUA, name="Someone Else")
        self.assertEqual(Customer.objects.get().name, "Efua Test")

    def test_orders_without_a_phone_are_mentioned(self):
        placed = self.buy()
        Order.objects.filter(pk=placed.pk).update(customer=None, by_hand=True)
        self.assertContains(self.client.get(reverse("customers")), "1 order you added has no phone number")
