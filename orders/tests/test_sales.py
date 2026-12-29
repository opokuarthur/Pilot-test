from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from catalog.models import LinkTap
from catalog.tests.helpers import make_item
from orders.models import Order
from stores.tests.test_store import make_store

from .helpers import OrderTestCase, order


class SalesTests(OrderTestCase):
    """The item costs GH₵117 and sells for GH₵200, unless a test says otherwise."""

    def setUp(self):
        super().setUp()
        self.order = order(self.item, quantity=2)
        self.change(status="confirmed")

    def change(self, **fields):
        Order.objects.filter(pk=self.order.pk).update(**fields)

    def page(self, **query):
        return self.client.get(reverse("sales"), query)

    def totals(self, **query):
        totals = self.page(**query).context["totals"]
        return totals["sales"], totals["profit"], totals["orders"], totals["sold"]

    def test_sales_and_profit_leave_out_delivery(self):
        self.change(fee=30, total=430)

        self.assertEqual(self.totals(), (400, 166, 1, 2))

    def test_new_and_cancelled_orders_do_not_count(self):
        for status in ["new", "cancelled"]:
            self.change(status=status)
            self.assertEqual(self.totals(), (0, 0, 0, 0))
            self.assertEqual(self.page().context["owed"]["total"], 0)

    def test_agreed_price_lowers_the_profit(self):
        self.order.lines.update(price=150)

        self.assertEqual(self.totals()[:2], (300, 66))

    def test_a_loss_is_shown_as_a_loss(self):
        self.order.lines.update(price=100)

        self.assertContains(self.page(), "-GH₵34")

    def test_editing_an_item_does_not_change_the_past(self):
        self.item.price, self.item.cost = 999, 1
        self.item.save()

        self.assertEqual(self.totals()[:2], (400, 166))

    def test_periods(self):
        midnight = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        for days, counted in [(6, ["week", "month", "all"]), (7, ["month", "all"]), (30, ["all"])]:
            self.change(created_at=midnight - timedelta(days=days))
            for period in ["week", "month", "all"]:
                with self.subTest(days=days, period=period):
                    self.assertEqual(self.totals(period=period)[2], int(period in counted))

    def test_unknown_period_shows_the_week(self):
        self.assertEqual(self.page(period="<script>").context["period"], "week")

    def test_money_owed_includes_delivery_and_old_orders(self):
        self.change(total=430, created_at=timezone.now() - timedelta(days=90))
        self.assertEqual(self.page().context["owed"], {"total": 430, "orders": 1})

        self.change(is_paid=True)
        self.assertEqual(self.page().context["owed"], {"total": 0, "orders": 0})

    def test_best_items_by_profit_or_by_number_sold(self):
        coat = make_item(self.store, "Coat", price=900, cost=100)
        Order.objects.filter(pk=order(coat).pk).update(status="completed")

        names = lambda **query: [row["title"] for row in self.page(**query).context["items"]]
        self.assertEqual(names(), ["Coat", "Black Shirt"])
        self.assertEqual(names(most="sold"), ["Black Shirt", "Coat"])

    def test_each_app_shows_taps_and_orders(self):
        self.change(app="tiktok")
        LinkTap.add(self.item, "tiktok")
        LinkTap.add(self.item, "snapchat")

        rows = [(row["label"], row["taps"], row["orders"], row["sales"]) for row in self.page().context["apps"]]
        self.assertEqual(rows, [("TikTok", 1, 1, 400), ("Snapchat", 1, 0, 0)])

    def test_another_vendor_sees_none_of_it(self):
        LinkTap.add(self.item, "tiktok")
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)

        for url in [reverse("sales") + "?period=all", reverse("dashboard")]:
            self.assertNotContains(self.client.get(url), "Black Shirt")
        context = self.page(period="all").context
        self.assertEqual(self.totals(period="all"), (0, 0, 0, 0))
        self.assertEqual((context["owed"]["total"], context["items"], context["apps"]), (0, [], []))

    def test_chart_has_every_day_and_adds_up(self):
        self.size.stock = 5
        self.size.save()
        old = order(self.item, quantity=1)
        Order.objects.filter(pk=old.pk).update(status="completed", created_at=timezone.now() - timedelta(days=3))

        chart = self.page().context["chart"]

        self.assertEqual([day["sales"] for day in chart["days"]], [0, 0, 0, 200, 0, 0, 400])
        self.assertEqual((chart["top"], chart["days"][-1]["height"]), (400, 100))
        self.assertEqual(len(self.page(period="month").context["chart"]["days"]), 30)
        self.assertIsNone(self.page(period="all").context["chart"])

    def test_chart_is_empty_for_another_vendor(self):
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)

        for url in [reverse("sales"), reverse("dashboard")]:
            self.assertEqual({day["sales"] for day in self.client.get(url).context["chart"]["days"]}, {0})

    def test_opening_the_page_with_no_sales(self):
        Order.objects.all().delete()

        self.assertContains(self.page(period="all"), "No sales yet")
