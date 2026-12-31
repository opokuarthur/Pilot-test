"""Selling on credit: paying later or bit by bit, and who still owes what."""

from datetime import timedelta
from decimal import Decimal
from urllib.parse import unquote

from django.test import Client
from django.urls import reverse
from django.utils import timezone

from orders import reports, services
from orders.customers import find_customers
from orders.models import Order, OrderPayment
from orders.periods import period

from .helpers import OrderTestCase, order
from .test_by_hand import details


class CreditTestCase(OrderTestCase):
    """One order for GH₵200, confirmed by the vendor."""

    def setUp(self):
        super().setUp()
        self.store.momo_network, self.store.momo_number, self.store.momo_name = "mtn", "+233555550142", "Ama Test"
        self.store.save()
        self.order = order(self.item, payment="momo")
        services.move_order(self.store, self.order.number, "new")
        self.today = timezone.localdate()

    def post(self, name, **data):
        response = self.client.post(reverse(name, args=[self.order.number]), data, follow=True)
        self.order.refresh_from_db()
        return response

    def pay(self, amount, was=None, **changes):
        was = self.order.paid_amount if was is None else was
        return self.post("order_payment", **{"amount": amount, "was": was, "method": "momo", "paid_on": self.today, **changes})

    def track(self):
        return Client().get(self.order.get_absolute_url())

    def owed(self):
        return reports.owed(self.store)["total"]


class PartPaymentTests(CreditTestCase):
    def test_paying_bit_by_bit_until_nothing_is_left(self):
        page = self.pay("50")
        self.assertContains(page, "GH₵50 added. GH₵150 left.")
        self.assertContains(page, "GH₵50 paid, GH₵150 left")
        self.assertEqual((self.order.is_paid, self.order.left, self.owed()), (False, 150, 150))
        self.assertEqual(find_customers(self.store).get().owes, 150)
        self.assertContains(self.client.get(reverse("orders")), "GH₵150 left")
        self.assertContains(self.track(), "GH₵150 left to pay")
        self.assertContains(self.track(), "You've paid GH₵50 of GH₵200")

        self.assertContains(self.pay("150", method="cash"), "all paid now")

        self.assertEqual((self.order.is_paid, self.order.left, self.owed()), (True, 0, 0))
        self.assertEqual(find_customers(self.store).get().owes, 0)
        self.assertContains(self.track(), "Paid. Thank you.")

    def test_profit_counts_when_it_is_sold(self):
        before = reports.totals(self.store, period("week"))
        self.pay("50")
        self.assertEqual(reports.totals(self.store, period("week")), before)
        self.assertContains(self.client.get(reverse("sales")), "GH₵150 of the money is still to come")

    def test_a_double_tap_counts_once(self):
        self.pay("50", was="0.00")
        self.assertContains(self.pay("50", was="0.00"), "Nothing was added")
        self.assertEqual(self.order.paid_amount, 50)

    def test_amounts_and_days_that_cannot_be_right(self):
        tomorrow = self.today + timedelta(days=1)
        for changes, problem in [
            ({"amount": "200.01"}, "only have GH₵200 left"), ({"amount": "0"}, "Enter how much they paid"),
            ({"amount": "-5"}, "Enter how much they paid"), ({"amount": "NaN"}, "Enter a number"),
            ({"amount": "5", "paid_on": tomorrow}, "come yet"), ({"amount": "5", "method": "gold"}, "valid choice"),
        ]:  # fmt: skip
            with self.subTest(changes):
                self.assertContains(self.pay(**changes), problem)
        self.assertFalse(OrderPayment.objects.exists())
        self.assertFalse(services.add_payment(
            self.store, self.order.number, was=0, amount=Decimal(201), method="cash", paid_on=self.today
        ))  # fmt: skip

    def test_a_mistake_can_be_removed(self):
        self.pay("50")
        self.pay("150")
        first = self.order.payments.first()
        self.assertContains(self.post("order_payment_remove", payment=first.pk), "GH₵50 is removed")
        self.assertEqual((self.order.is_paid, self.order.left), (False, 50))
        for wrong in [first.pk, "", "x", "٣", "9" * 30]:
            self.assertEqual(self.post("order_payment_remove", payment=wrong).status_code, 404)

    def test_a_payment_of_another_order_is_not_found_here(self):
        other = order(self.item, phone="+233555550191")
        services.set_paid(self.store, other.number, "yes")
        self.assertEqual(self.post("order_payment_remove", payment=other.payments.get().pk).status_code, 404)
        self.assertTrue(other.payments.exists())

    def test_paid_the_rest_and_back(self):
        self.pay("50")
        self.post("order_paid", paid="yes")
        self.post("order_paid", paid="yes")
        self.assertEqual([each.amount for each in self.order.payments.all()], [50, 150])
        self.post("order_paid", paid="no")
        self.assertEqual((self.order.is_paid, self.order.paid_amount), (False, 50))

    def test_orders_paid_before_we_kept_payments(self):
        Order.objects.update(is_paid=True)
        self.assertEqual(self.owed(), 0)
        self.assertContains(self.client.get(reverse("order_detail", args=[1001])), "Mark as not paid")
        self.post("order_paid", paid="no")
        self.assertEqual((self.order.is_paid, self.order.left), (False, 200))

    def test_nothing_is_added_to_a_cancelled_order(self):
        self.pay("50")
        self.post("order_cancel")
        self.assertContains(self.pay("50"), "Nothing was added")
        self.assertEqual((self.order.paid_amount, self.owed()), (50, 0))
        self.assertContains(self.client.get(reverse("order_detail", args=[1001])), "They paid GH₵50 for this order")
        self.assertContains(self.track(), "Ask Ama Fashion to send it back")


class ReturnTests(CreditTestCase):
    def setUp(self):
        super().setUp()
        self.order = order(make_two(self), quantity=2, payment="cash", phone="+233555550191")
        for status in ["new", "confirmed", "on_the_way"]:
            services.move_order(self.store, self.order.number, status)
        self.order.refresh_from_db()

    def give_back(self, quantity):
        line = self.order.lines.get()
        services.return_items(
            self.store, self.order.number, line.pk, was=line.returned, quantity=quantity, can_resell=True, reason="size"
        )
        self.order.refresh_from_db()

    def test_a_return_lowers_what_is_left(self):
        self.pay("50")
        self.give_back(1)
        self.assertEqual((self.order.left, self.order.is_paid, self.order.refund), (150, False, 0))

    def test_paid_more_than_they_kept(self):
        self.pay("250")
        self.give_back(1)
        self.assertEqual((self.order.left, self.order.is_paid, self.order.refund), (0, True, 50))
        self.assertContains(self.client.get(reverse("order_detail", args=[self.order.number])), "They paid GH₵50 for what came back")
        self.assertContains(self.track(), "You paid GH₵50 for what you returned")

    def test_paid_after_the_return_needs_no_refund(self):
        self.give_back(1)
        self.post("order_paid", paid="yes")
        self.assertEqual((self.order.paid_amount, self.order.refund), (200, 0))

    def test_everything_came_back(self):
        self.pay("50")
        self.give_back(2)
        self.assertEqual((self.order.status, self.order.refund), ("returned", 50))
        self.assertContains(self.track(), "You paid GH₵50 for what you returned")


def make_two(test):
    test.size.stock = 5
    test.size.save()
    return test.item


class PayLaterTests(CreditTestCase):
    def late(self, days=1):
        Order.objects.filter(pk=self.order.pk).update(on_credit=True, pay_by=self.today - timedelta(days=days))

    def test_the_vendor_agrees_and_the_customer_sees_it(self):
        self.assertNotContains(self.track(), "pay later")
        day = self.today + timedelta(days=14)
        page = self.post("order_credit", pay_by=day)
        self.assertEqual((self.order.on_credit, self.order.pay_by), (True, day))
        self.assertContains(page, "finish paying by")
        self.assertContains(self.track(), "Ama Fashion agreed that you can pay later")

        self.post("order_credit", pay_by="")
        self.assertEqual((self.order.on_credit, self.order.pay_by), (True, None))

    def test_a_day_that_has_passed(self):
        self.assertContains(self.post("order_credit", pay_by=self.today - timedelta(days=1)), "This day has passed")
        self.assertFalse(self.order.on_credit)

    def test_customers_cannot_ask_for_credit(self):
        item = f"/ama-fashion/black-shirt/order/?size={self.size.pk}"
        self.assertNotContains(Client().get(item), "later")
        fresh = order(self.item, phone="+233555550192", payment="cash")
        self.assertFalse(fresh.on_credit)

    def test_late_only_once_the_agreed_day_has_passed(self):
        Order.objects.update(created_at=timezone.now() - timedelta(days=10))
        self.assertEqual(reports.owed(self.store)["late"], 200)  # Nothing agreed, and it's old.
        self.post("order_credit", pay_by=self.today)
        self.assertEqual(reports.owed(self.store)["late"], 0)
        self.assertNotContains(self.client.get(reverse("dashboard")), "is late")
        self.late()
        self.assertEqual(reports.owed(self.store)["late"], 200)
        self.assertContains(self.client.get(reverse("dashboard")), "customer payment is late")
        self.assertContains(self.client.get(reverse("orders")), "GH₵200 late")
        self.assertContains(self.track(), "It was due on")

    def test_who_owes_you(self):
        url = reverse("owing")
        self.pay("50")
        self.late(3)
        page = self.client.get(url)
        for text in ["Efua Test", "GH₵150", "paid GH₵50 of GH₵200", "Was due", "https://wa.me/233555550190"]:
            self.assertContains(page, text)
        message = unquote(page.context["page"][0].remind_url)
        self.assertIn("Hello Efua, this is Ama Fashion.", message)
        self.assertIn("You've paid GH₵50 and GH₵150 is left, which was due on", message)
        self.assertIn(self.order.get_absolute_url(), message)
        for show in ["late", "credit"]:
            self.assertContains(self.client.get(url, {"show": show}), "Efua Test")
        self.pay("150")
        self.assertContains(self.client.get(url), "Nobody owes you anything")

    def test_new_orders_are_not_debts_yet(self):
        order(self.item, name="Kojo", phone="+233555550193")
        self.assertNotContains(self.client.get(reverse("owing")), "Kojo")

    def test_the_customer_sends_part_of_it(self):
        self.post("order_credit", pay_by="")
        say = reverse("order_say_paid", args=[self.order.token])
        for wrong in ["-5", "0", "abc"]:
            self.assertContains(Client().post(say, {"amount": wrong}, follow=True), "Order 1001")
        self.order.refresh_from_db()
        self.assertEqual(self.order.claim, "")

        Client().post(say, {"amount": "80"})
        self.assertContains(self.track(), "You said you sent <b>GH₵80</b>")
        self.assertContains(self.client.get(reverse("order_detail", args=[1001])), "Did you get GH₵80?")
        self.post("order_paid", paid="got")
        self.post("order_paid", paid="got")  # A double tap.
        self.assertEqual((self.order.paid_amount, self.order.left, self.order.claim), (80, 120, ""))
        self.assertEqual(self.order.payments.get().method, "momo")

        Client().post(say, {"amount": "120"})  # All that's left.
        self.post("order_paid", paid="got")
        self.assertTrue(self.order.is_paid)

    def test_the_download_agrees(self):
        self.pay("50")
        text = self.client.get(reverse("order_download")).content.decode()
        self.assertIn("50.00,150.00,Part", text)


class ByHandTests(CreditTestCase):
    def add(self, **changes):
        url = reverse("order_add_details", args=[self.item.pk])
        return self.client.post(url, details(size=self.size.pk, **changes), follow=True)

    def test_a_sale_in_person_with_part_paid(self):
        day = self.today + timedelta(days=7)
        page = self.add(paid_with="part", paid_so_far="120", part_with="cash", pay_by=day)
        placed = Order.objects.get(by_hand=True)
        self.assertEqual((placed.is_paid, placed.left, placed.on_credit, placed.pay_by), (False, 80, True, day))
        self.assertContains(page, "GH₵120 paid, GH₵80 left")

    def test_part_needs_an_amount_below_the_price(self):
        self.assertContains(self.add(paid_with="part"), "Enter how much they")
        self.assertContains(self.add(paid_with="part", paid_so_far="200"), "the full price")
        self.assertContains(self.add(paid_with="no", pay_by=self.today - timedelta(days=1)), "before the day you sold it")
        self.assertFalse(Order.objects.filter(by_hand=True).exists())

    def test_answers_that_do_not_fit_are_left_out(self):
        self.add(paid_with="momo", paid_so_far="20", pay_by=self.today)
        placed = Order.objects.get(by_hand=True)
        self.assertEqual((placed.is_paid, placed.paid_amount, placed.on_credit), (True, 200, False))

    def test_nothing_paid_yet_with_a_day(self):
        self.add(paid_with="no", pay_by=self.today + timedelta(days=7))
        placed = Order.objects.get(by_hand=True)
        self.assertEqual((placed.is_paid, placed.left, placed.on_credit), (False, 200, True))

    def test_deleting_it_takes_its_payments_too(self):
        self.add(paid_with="part", paid_so_far="120", part_with="cash")
        placed = Order.objects.get(by_hand=True)
        self.client.post(reverse("order_delete", args=[placed.number]))
        self.assertFalse(OrderPayment.objects.exists())
