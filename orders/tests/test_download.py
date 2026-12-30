import csv
import io
from decimal import Decimal

from django.urls import reverse
from django.utils import timezone

from catalog.tests.helpers import make_item
from orders import reports
from orders.periods import period
from orders.models import Order, OrderItem
from orders.services import place_basket
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class DownloadTests(OrderTestCase):
    def setUp(self):
        super().setUp()
        self.item.sizes.update(stock=50)

    def rows(self, **query):
        response = self.client.get(reverse("order_download"), query)
        self.assertEqual((response.status_code, response["Content-Type"]), (200, "text/csv; charset=utf-8"))
        return list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))

    def total(self, rows, column):
        return sum(Decimal(row[column] or 0) for row in rows)

    def test_one_order(self):
        order(self.item, name="Ɛfua Ɔsei", quantity=2)
        response = self.client.get(reverse("order_download"))
        self.assertTrue(response.content.startswith(b"\xef\xbb\xbf"))
        self.assertIn(f'ama-fashion-orders-{timezone.localdate()}.csv"', response["Content-Disposition"])

        (row,) = self.rows()
        self.assertEqual(
            (row["Order"], row["Date"], row["Status"], row["Customer"], row["Phone"], row["Item"], row["Quantity"]),
            ("1001", str(timezone.localdate()), "New", "Ɛfua Ɔsei", "055 555 0190", "Black Shirt", "2"),
        )
        self.assertEqual((row["Sales"], row["Order total"], row["Still owed"]), ("0", "400.00", "0"))

    def test_columns_add_up_to_the_sales_page(self):
        shoes = make_item(self.store, "Tan Loafer", price=300, cost=100, stock=9)
        zone = self.store.zones.create(name="Osu", fee=20)
        wanted = [(self.size.pk, 1, Decimal(200)), (shoes.sizes.get().pk, 2, Decimal(300))]
        details = {"name": "Efua", "phone": "+233555550190", "address": "", "note": "", "payment": "cash", "app": "x"}
        place_basket(self.store, wanted, form_key="7d1f3e0a-52a5-4f0e-9d2c-0b8a3e2f1c11", zone=zone, **details)
        for _ in range(3):
            order(self.item)
        Order.objects.filter(number__in=[1001, 1002]).update(status="completed")
        Order.objects.filter(number=1003).update(status="cancelled")
        line = OrderItem.objects.get(item=shoes)
        self.client.post(
            reverse("order_return", args=[1001]),
            {"line": line.pk, "was": 0, "quantity": 1, "can_resell": "no", "reason": "damaged"},
        )

        rows = self.rows()
        self.assertEqual([row["Order"] for row in rows], ["1004", "1003", "1002", "1001", "1001"])
        totals = reports.totals(self.store, period("all"))
        self.assertEqual(self.total(rows, "Sales"), totals["sales"])
        self.assertEqual(self.total(rows, "Profit"), totals["profit"])
        self.assertEqual(self.total(rows, "Still owed"), reports.owed(self.store)["total"])
        self.assertEqual(self.total(rows, "Delivery fee"), 20)

    def test_formulas_are_made_harmless(self):
        order(self.item, name='=HYPERLINK("http://bad.example")', address=" +1+1", note="@SUM(A1)", phone="+447700900123")
        (row,) = self.rows()
        self.assertEqual(row["Customer"], '\'=HYPERLINK("http://bad.example")')
        self.assertEqual((row["Address"], row["Message"], row["Phone"]), ("' +1+1", "'@SUM(A1)", "00 447700900123"))

    def test_period(self):
        old = order(self.item)
        Order.objects.filter(pk=old.pk).update(created_at=timezone.now() - timezone.timedelta(days=10))
        order(self.item)
        self.assertEqual([row["Order"] for row in self.rows(period="week")], ["1002"])
        for period in ["month", "all", "nonsense", ""]:
            self.assertEqual(len(self.rows(period=period)), 2)

    def test_only_your_own_orders(self):
        other = make_store("Kofi Wear", "kofi@example.com")
        order(make_item(other, "Jacket"), name="Kofi's customer")
        self.assertEqual(self.rows(), [])
        self.client.logout()
        url = reverse("order_download")
        self.assertRedirects(self.client.get(url), f"{reverse('login')}?next={url}")

    def test_many_orders_stay_quick(self):
        for _ in range(3):
            order(self.item, phone=f"+23355555019{_}")
        with self.assertNumQueries(5):  # The same number however many orders there are.
            self.rows()
