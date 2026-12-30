import uuid
from datetime import timedelta

from django import forms
from django.utils import timezone

from catalog.models import LinkTap
from catalog.templatetags.money import cedis
from stores.phones import clean_phone

from .models import Order, Return

App = LinkTap.App
MONEY = forms.NumberInput(attrs={"inputmode": "decimal", "step": "0.01"})


class ZoneField(forms.ModelChoiceField):
    def label_from_instance(self, zone):
        return f"{zone.name}, {cedis(zone.fee)}"


class AddOrderForm(forms.Form):
    """A sale made in a chat or in person. "item" is None for something the vendor never posted."""

    APPS = [App.WHATSAPP, App.INSTAGRAM, App.SNAPCHAT, App.TIKTOK, App.FACEBOOK, App.X, App.IN_PERSON, App.OTHER]

    form_key = forms.UUIDField(widget=forms.HiddenInput)
    name = forms.CharField(label="what did you sell?", max_length=80)
    size = forms.ModelChoiceField(queryset=None, empty_label=None, widget=forms.RadioSelect, label="which size?")
    quantity = forms.IntegerField(
        label="how many?", min_value=1, max_value=9999, initial=1, widget=forms.NumberInput(attrs={"inputmode": "numeric"})
    )
    price = forms.DecimalField(label="price for each (GH₵)", min_value=0, max_digits=8, decimal_places=2, widget=MONEY)
    cost = forms.DecimalField(
        label="what each one cost you (GH₵)", min_value=0, max_digits=8, decimal_places=2, widget=MONEY
    )
    app = forms.ChoiceField(label="where did you sell it?", choices=[("", "Choose one"), *((a.value, a.label) for a in APPS)])
    sold_on = forms.DateField(label="when?", widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"))
    paid_with = forms.ChoiceField(
        label="have they paid?",
        choices=[("", "Choose one"), ("momo", "Yes, by Mobile Money"), ("cash", "Yes, in cash"), ("no", "Not yet")],
    )  # fmt: skip
    delivered = forms.BooleanField(label="the customer has it already", required=False, initial=True)
    from_stock = forms.BooleanField(
        label="take it off my stock", required=False, initial=True, help_text="Untick if you've already counted it."
    )
    customer_name = forms.CharField(label="customer's name", max_length=80, required=False)
    phone = forms.CharField(
        label="customer's phone", max_length=20, required=False, widget=forms.TextInput(attrs={"type": "tel"})
    )
    address = forms.CharField(label="where it goes", max_length=200, required=False)
    fee = forms.DecimalField(
        label="delivery fee they pay you (GH₵)", min_value=0, max_digits=8, decimal_places=2, required=False, widget=MONEY
    )

    def __init__(self, *args, item=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.item = item
        today = timezone.localdate()
        self.initial.update(form_key=uuid.uuid4(), sold_on=today)
        self.fields["sold_on"].widget.attrs.update(max=today.isoformat())
        if item is None:
            for field in ["size", "from_stock"]:
                del self.fields[field]
            return
        del self.fields["name"], self.fields["cost"]
        self.initial["price"] = item.price
        sizes = item.sizes.all()
        self.fields["size"].queryset = sizes
        self.fields["size"].label_from_instance = lambda size: f"{size.size} ({size.stock} left)"
        if len(sizes) == 1:
            self.initial["size"] = sizes[0].pk

    @property
    def main_fields(self):
        names = ["name", "size", "quantity", "price", "cost", "app", "sold_on", "paid_with", "delivered", "from_stock"]
        return [self[name] for name in names if name in self.fields and name != "size"]

    @property
    def customer_fields(self):
        return [self[name] for name in ["customer_name", "phone", "address", "fee"]]

    def clean_sold_on(self):
        day, today = self.cleaned_data["sold_on"], timezone.localdate()
        if day > today:
            raise forms.ValidationError("This day hasn't come yet.")
        if day < today - timedelta(days=730):
            raise forms.ValidationError("Choose a day in the last two years.")
        return day

    def clean_phone(self):
        phone = self.cleaned_data["phone"]
        return clean_phone(phone) if phone else ""

    def clean_paid_with(self):
        paid_with = self.cleaned_data["paid_with"]
        return "" if paid_with == "no" else paid_with

    def clean_customer_name(self):
        return self.cleaned_data["customer_name"] or "Customer"

    def clean_fee(self):
        return self.cleaned_data["fee"] or 0

    def clean(self):
        data = super().clean()
        if data.get("price") and data.get("quantity") and data["price"] * data["quantity"] > 10_000_000:
            raise forms.ValidationError("That's a very large order. Check the price and how many.")
        return data

    def details(self):
        """What services.add_order needs, whichever kind of sale it is."""
        return {"item": self.item, "size": None, "name": "", "cost": 0, "from_stock": False, **self.cleaned_data}


class ReviewForm(forms.Form):
    stars = forms.TypedChoiceField(
        choices=[(1, "1 star"), (2, "2 stars"), (3, "3 stars"), (4, "4 stars"), (5, "5 stars")],
        coerce=int,
        widget=forms.RadioSelect,
        error_messages={"required": "Tap the stars first."},
    )
    words = forms.CharField(
        label="how was it?", max_length=400, required=False, widget=forms.Textarea(attrs={"rows": 3}),
        help_text="Everyone can read this, with your first name.",
    )  # fmt: skip


class ReturnForm(forms.Form):
    """What came back. The order page draws one for each line that still has something to return."""

    line = forms.IntegerField(widget=forms.HiddenInput)
    was = forms.IntegerField(widget=forms.HiddenInput)
    quantity = forms.IntegerField(label="how many came back?", min_value=1)
    reason = forms.ChoiceField(label="why?", choices=[("", "Choose a reason"), *Return.Reason.choices])
    can_resell = forms.ChoiceField(
        label="can you sell it again?",
        choices=[("yes", "Yes, put it back in stock"), ("no", "No, it's damaged or worn")],
        widget=forms.RadioSelect,
    )

    def __init__(self, *args, line=None, **kwargs):
        super().__init__(*args, **kwargs)
        if line:
            self.sold = line
            self.initial = {"line": line.pk, "was": line.returned, "quantity": line.kept}
            if not line.item_size_id:  # Never posted, or deleted since.
                self.fields["can_resell"].choices = [("yes", "Yes"), ("no", "No, it's damaged or worn")]
            self.fields["quantity"].widget.attrs.update(max=line.kept, inputmode="numeric")

    def clean_can_resell(self):
        return self.cleaned_data["can_resell"] == "yes"


class CheckoutForm(forms.Form):
    quantity = forms.IntegerField(min_value=1, max_value=100, initial=1, label="How many?")
    name = forms.CharField(max_length=80, label="Your name", widget=forms.TextInput(attrs={"autocomplete": "name"}))
    phone = forms.CharField(
        max_length=30, label="Phone number", widget=forms.TextInput(attrs={"type": "tel", "autocomplete": "tel"})
    )
    zone = ZoneField(queryset=None, label="Delivery area", empty_label="Choose your area")
    address = forms.CharField(
        max_length=200,
        label="Address or landmark",
        widget=forms.TextInput(attrs={"placeholder": "Street and nearest landmark"}),
    )
    note = forms.CharField(max_length=200, required=False, label="Message to the seller")
    payment = forms.ChoiceField(choices=Order.Payment, label="How will you pay?", widget=forms.RadioSelect)
    price_shown = forms.DecimalField(widget=forms.HiddenInput)
    form_key = forms.UUIDField(widget=forms.HiddenInput)

    def __init__(self, *args, store, price, most=None, **kwargs):
        """Without "most", nobody is asked how many: an agreed price is for one, and a basket already knows."""
        super().__init__(*args, **kwargs)
        if most is None:
            del self.fields["quantity"]
        else:
            self.fields["quantity"].widget.attrs["max"] = most
        self.fields["price_shown"].initial = price
        self.fields["form_key"].initial = uuid.uuid4()
        zones = store.zones.all()  # Only this store's areas can be chosen.
        if zones:
            self.fields["zone"].queryset = zones
        else:
            del self.fields["zone"]
        choices = []
        if store.momo_number:
            choices.append((Order.Payment.MOMO.value, "Mobile Money, before delivery"))
        if not (store.momo_number and store.momo_only):
            choices.append((Order.Payment.CASH.value, Order.Payment.CASH.label))
        self.fields["payment"].choices = choices
        self.fields["payment"].initial = self.fields["payment"].choices[0][0]

    def clean_phone(self):
        return clean_phone(self.cleaned_data["phone"])


class BasketCheckoutForm(CheckoutForm):
    # Exactly what the customer saw, so a change in another tab can't slip into the order.
    seen = forms.CharField(max_length=2000, widget=forms.HiddenInput)

    def __init__(self, *args, seen, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["seen"].initial = seen
