"""Where a customer tells us about a shop. The shop is never told who did."""

from django import forms
from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.views.decorators.cache import never_cache

from accounts.limits import HOUR, allow, visitor_ip
from config.sites import vendor_link

from .models import Report, Store


class ReportForm(forms.ModelForm):
    class Meta:
        model = Report
        fields = ["reason", "details", "contact"]
        widgets = {"details": forms.Textarea(attrs={"rows": 4})}
        help_texts = {
            "details": "Say which item or order it's about.",
            "contact": "Only if we may contact you. The shop never sees it.",
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["reason"].choices = [("", "Choose one"), *Report.Reason.choices]


@never_cache
def report(request, store_slug):
    # A closed shop can be reported too, so more customers can still tell us.
    store, done, too_many = get_object_or_404(Store, slug=store_slug), False, False
    form = ReportForm(request.POST or None, instance=Report(store=store, shop_name=store.name))
    if request.method == "POST" and form.is_valid():
        ip = visitor_ip(request)
        too_many = bool(ip) and not allow("report from", ip, most=10, within=HOUR)
        if not too_many:
            saved, done = form.save(), True
            if settings.ALERT_EMAIL and allow("report email", most=20, within=HOUR):
                link = vendor_link(reverse("admin:stores_report_change", args=[saved.pk]))
                words = f"Someone reported a shop: {saved.get_reason_display()}.\n\nRead it here: {link}"
                transaction.on_commit(
                    lambda: send_mail("TapnBuy: a shop was reported", words, None, [settings.ALERT_EMAIL], fail_silently=True),
                    robust=True,
                )
    context = {"shop": store, "form": form, "done": done, "too_many": too_many}
    return render(request, "stores/report.html", context, status=429 if too_many else 200)
