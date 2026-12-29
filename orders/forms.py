import uuid

from django import forms

from catalog.templatetags.money import cedis
from stores.phones import clean_phone

from .models import Order, Return


class ZoneField(forms.ModelChoiceField):
    def label_from_instance(self, zone):
        return f"{zone.name}, {cedis(zone.fee)}"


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

    def __init__(self, *args, item, size, price, one_only=False, **kwargs):
        super().__init__(*args, **kwargs)
        if one_only:  # An agreed price is for one item.
            del self.fields["quantity"]
        else:
            self.fields["quantity"].widget.attrs["max"] = size.stock
        self.fields["price_shown"].initial = price
        self.fields["form_key"].initial = uuid.uuid4()
        zones = item.store.zones.all()  # Only this store's areas can be chosen.
        if zones:
            self.fields["zone"].queryset = zones
        else:
            del self.fields["zone"]
        if not item.store.momo_number:
            self.fields["payment"].choices = [(Order.Payment.CASH.value, Order.Payment.CASH.label)]
        self.fields["payment"].initial = self.fields["payment"].choices[0][0]

    def clean_phone(self):
        return clean_phone(self.cleaned_data["phone"])
