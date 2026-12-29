import uuid

from django import forms

from stores.phones import clean_phone


class AskForm(forms.Form):
    asked = forms.DecimalField(
        label="Your price (GH₵)", min_value=1, max_digits=8, decimal_places=2,
        widget=forms.NumberInput(attrs={"inputmode": "decimal", "step": "0.01", "class": "big-number"}),
    )  # fmt: skip
    name = forms.CharField(max_length=80, label="Your name", widget=forms.TextInput(attrs={"autocomplete": "name"}))
    phone = forms.CharField(
        max_length=30, label="Phone number", widget=forms.TextInput(attrs={"type": "tel", "autocomplete": "tel"})
    )
    note = forms.CharField(max_length=200, required=False, label="Message to the seller")
    form_key = forms.UUIDField(widget=forms.HiddenInput, initial=uuid.uuid4)

    def __init__(self, *args, item, **kwargs):
        super().__init__(*args, **kwargs)
        self.item = item

    def clean_asked(self):
        asked = self.cleaned_data["asked"]
        if asked >= self.item.price:
            raise forms.ValidationError("Ask for less than the price it has now.")
        return asked

    def clean_phone(self):
        return clean_phone(self.cleaned_data["phone"])


class CounterForm(forms.Form):
    amount = forms.DecimalField(max_digits=8, decimal_places=2)
