import uuid
from datetime import timedelta
from unittest import mock

from django.urls import reverse
from django.utils import timezone

from catalog.models import Item, LinkTap
from catalog.tests.helpers import make_item
from offers.models import PriceRequest
from offers.services import ask
from orders import reports
from orders.models import Order
from orders.periods import Period, read_period
from stores.models import Store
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
        self.assertEqual(self.page(period="<script>").context["period"].key, "week")

    def test_money_owed_includes_delivery_and_old_orders(self):
        self.change(total=430, created_at=timezone.now() - timedelta(days=90))
        self.assertLessEqual({"total": 430, "orders": 1}.items(), self.page().context["owed"].items())

        self.change(is_paid=True)
        self.assertEqual(self.page().context["owed"]["total"], 0)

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
        # A shop's first sales can be older than the shop, when they were added by hand.
        self.assertEqual([day["sales"] for day in self.page(period="all").context["chart"]["days"]], [200, 0, 0, 400])

    def test_one_day_is_drawn_by_the_hour(self):
        now = timezone.localtime().replace(hour=14, minute=30)
        self.change(created_at=now)
        with mock.patch("django.utils.timezone.now", return_value=now + timedelta(minutes=5)):
            chart = self.page(period="today").context["chart"]

        self.assertEqual((chart["each"], len(chart["days"]), chart["days"][14]["sales"]), ("hour", 24, 400))
        self.assertEqual(chart["days"][14]["label"], "2 PM to 3 PM")
        self.assertEqual([day["ahead"] for day in chart["days"]].index(True), 15)  # Three o'clock hasn't come yet.

    def test_views_and_how_many_became_orders(self):
        visits = lambda: self.page().context["visits"]
        LinkTap.objects.create(item=self.item, app="tiktok", count=49)
        self.assertEqual((visits()["views"], visits()["rate"]), (49, None))  # Too few to say.
        LinkTap.add(self.item, "tiktok")
        self.assertEqual((visits()["views"], visits()["rate"]), (50, 2.0))
        self.change(by_hand=True)
        self.assertEqual(visits()["rate"], 0)
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)
        self.assertEqual(visits()["views"], 0)

    def test_the_curve_never_goes_past_the_numbers(self):
        points = reports._line([0, 400, 400, 0, 100], 400).replace("C", " ").replace("M", " ").replace("H", " ").split()
        heights = [float(point.split(",")[1]) for point in points if "," in point]
        self.assertEqual((min(heights), max(heights)), (0, 100))

    def test_chart_is_empty_for_another_vendor(self):
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)

        for url in [reverse("sales"), reverse("dashboard")]:
            self.assertEqual({day["sales"] for day in self.client.get(url).context["chart"]["days"]}, {0})

    def test_opening_the_page_with_no_sales(self):
        Order.objects.all().delete()

        self.assertContains(self.page(period="all"), "No sales yet")


class ComparingTests(OrderTestCase):
    """Three sales in the last 7 days, and what came before them."""

    def setUp(self):
        # Always noon, or "five minutes ago" is yesterday when the tests run around midnight.
        clock = mock.patch("django.utils.timezone.now", return_value=timezone.localtime().replace(hour=12, minute=0))
        clock.start()
        self.addCleanup(clock.stop)
        super().setUp()
        self.size.stock = 100
        self.size.save()
        self.start(days_ago=60)
        for days in [0, 1, 2]:
            self.sell(days)

    def start(self, days_ago):
        Store.objects.filter(pk=self.store.pk).update(created_at=timezone.now() - timedelta(days=days_ago))

    def sell(self, days_ago, minutes=5, **changes):
        placed = order(self.item)
        when = timezone.now() - timedelta(days=days_ago, minutes=minutes)
        Order.objects.filter(pk=placed.pk).update(**{"status": "completed", "is_paid": True, "created_at": when, **changes})
        return placed

    def context(self, **query):
        return self.client.get(reverse("sales"), query).context

    def test_up_down_and_the_same(self):
        self.assertEqual(self.context()["change"]["sales"], {"by": 600, "way": "up", "percent": None})
        for days in [7, 8, 9, 10, 11]:
            self.sell(days)
        change = self.context()["change"]
        self.assertEqual(change["sales"], {"by": 400, "way": "down", "percent": 40})
        self.assertEqual(change["average"]["way"], "same")
        self.assertContains(self.client.get(reverse("sales")), "GH₵166 less than the 7 days before")

    def test_the_time_before_stops_at_the_same_time_of_day(self):
        self.sell(7, minutes=-5)  # Five minutes later than now, a week ago. It isn't in either period.
        context = self.context()
        self.assertEqual((context["totals"]["sales"], context["change"]["sales"]["by"]), (600, 600))
        self.assertEqual(sum(day["before"] for day in context["chart"]["days"]), 0)

    def test_a_young_shop_is_not_compared(self):
        self.start(days_ago=10)
        context = self.context()
        self.assertIsNone(context["change"])
        self.assertEqual(context["compares_from"], timezone.localdate() + timedelta(days=3))
        self.assertIsNone(context["chart"]["line_before"] or None)
        self.start(days_ago=13)
        self.assertIsNotNone(self.context()["change"])
        self.assertIsNone(self.context(period="all")["change"])

    def test_picking_dates(self):
        self.sell(40)
        day = timezone.localdate() - timedelta(days=40)
        for first, last in [(day, day + timedelta(days=5)), (day + timedelta(days=5), day)]:
            context = self.context(**{"from": first.isoformat(), "to": last.isoformat()})
            self.assertEqual((context["totals"]["sales"], len(context["chart"]["days"])), (200, 6))
            self.assertIn(day.strftime("%-d %b %Y"), context["period"].name)
        rows = self.client.get(reverse("order_download"), {"from": day.isoformat(), "to": day.isoformat()})
        self.assertEqual(len(rows.content.decode().strip().splitlines()), 2)

    def test_dates_that_make_no_sense(self):
        for first, last in [("x", "2026-01-01"), ("2026-02-31", "2026-03-01"), ("", "2026-01-01"), ("\x00", "1")]:
            self.assertEqual(read_period({"from": first, "to": last}, "week").key, "week")
        long = read_period({"from": "0001-01-01", "to": "9999-12-31"}, "week")
        self.assertEqual((long.first.year, long.last), (2020, timezone.localdate()))
        self.assertEqual(self.context(**{"from": "0001-01-01", "to": "9999-12-31"})["totals"]["sales"], 600)

    def test_long_periods_are_drawn_by_week_or_month(self):
        today = timezone.localdate()
        for days, each in [(62, "day"), (63, "week"), (190, "week"), (191, "month"), (800, "month")]:
            for days_ago in [days - 1, days // 2]:
                self.sell(days_ago, minutes=0)
            period = Period("dates", today - timedelta(days=days - 1), today)
            chart = reports.chart(self.store, period)
            with self.subTest(days=days):
                self.assertEqual(chart["each"], each)
                self.assertEqual(
                    sum(day["sales"] for day in chart["days"]), reports.totals(self.store, period)["sales"]
                )
                self.start(days_ago=4000)
                both = reports.chart(self.store, period, with_before=True)
                before = reports.totals(self.store, period.before)["sales"]
                self.assertEqual(sum(day["before"] for day in both["days"]), before)

    def test_customers_who_came_back(self):
        self.sell(20)  # The same phone every time.
        Order.objects.filter(pk=self.sell(1).pk).update(customer=None)
        other = order(self.item, phone="+233555550177")
        Order.objects.filter(pk=other.pk).update(status="confirmed")
        self.assertEqual(self.context()["buyers"], {"total": 2, "again": 1, "once": 1, "no_phone": 1})

    def test_bargaining(self):
        offers = [
            ask(item=self.item, size=self.size, form_key=uuid.uuid4(), name="Efua", phone="+233555550190",
                asked=150, note="", app="instagram")
            for _ in range(2)
        ]  # fmt: skip
        PriceRequest.objects.filter(pk=offers[0].pk).update(order=Order.objects.first())
        Order.objects.first().lines.update(price=150)
        self.assertEqual(self.context()["bargaining"], {"asked": 2, "sales": 150, "off": 50, "bought": 1})

    def test_best_app_needs_enough_behind_it(self):
        def row(app, taps, orders, by_hand=0):
            return {"app": app, "label": app, "taps": taps, "orders": orders, "by_hand": by_hand}

        best = reports.best_app([row("whatsapp", 100, 10), row("tiktok", 200, 4)])
        self.assertEqual((best["best"]["app"], best["worst"]["app"], best["times"]), ("whatsapp", "tiktok", 5))
        for rows in [
            [row("whatsapp", 49, 10), row("tiktok", 200, 4)],  # Too few views.
            [row("whatsapp", 100, 10, by_hand=8), row("tiktok", 200, 1)],  # Mostly added by hand.
            [row("whatsapp", 100, 10), row("tiktok", 100, 9)],  # Too close.
            [row("whatsapp", 100, 10), row("other", 200, 0)],  # We don't know who that was.
        ]:
            self.assertIsNone(reports.best_app(rows))
        self.assertIsNone(reports.best_app([row("x", 100, 9), row("tiktok", 90, 0)])["times"])

    def advice(self):
        return [each["title"] for each in self.context()["advice"]]

    def test_advice(self):
        self.assertEqual(self.advice(), [])
        self.size.stock = 2
        self.size.save()
        self.assertEqual(self.advice(), ["Black Shirt is almost finished"])
        self.size.stock = 0
        self.size.save()
        self.assertEqual(self.advice(), ["Black Shirt is sold out"])

        coat = make_item(self.store, "Coat", price=900, cost=100, stock=3)
        LinkTap.objects.create(item=coat, app="tiktok", count=60)
        self.assertEqual(self.advice()[1:], ["Many people look at Coat, few buy it"])
        Item.objects.filter(pk=coat.pk).update(created_at=timezone.now() - timedelta(days=31))
        LinkTap.objects.all().delete()
        (quiet,) = self.context()["advice"][1:]
        self.assertEqual(quiet["title"], "1 item hasn't sold in 30 days")
        self.assertIn("GH₵300", quiet["text"])

    def test_advice_about_unpaid_orders(self):
        self.sell(2, is_paid=False)
        self.assertEqual(self.advice(), [])  # It may not have been delivered yet.
        self.sell(9, is_paid=False)
        (late,) = self.context()["advice"]
        self.assertEqual((late["title"], late["url"]), ("1 order still not paid", reverse("owing") + "?show=late"))
        self.assertContains(self.client.get(reverse("sales")), "9 days ago")

    def test_another_vendor_sees_none_of_it(self):
        self.sell(9, is_paid=False)
        self.client.force_login(make_store("Kofi Wear", "kofi@example.com").owner)
        context = self.context(period="all")
        self.assertEqual((context["advice"], context["buyers"]["total"], context["bargaining"]["asked"]), ([], 0, 0))
