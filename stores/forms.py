from django import forms

from .models import DeliveryZone, Store
from .phones import clean_phone


class StoreCreateForm(forms.ModelForm):
    """Only what we need on day one. The rest can wait."""

    class Meta:
        model = Store
        fields = ["name", "whatsapp"]
        widgets = {"whatsapp": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel"})}
        help_texts = {
            "name": "Your shop address is made from this name and stays the same afterwards.",
            "whatsapp": "Customers will use this to message you.",
        }

    def clean_whatsapp(self):
        return clean_phone(self.cleaned_data["whatsapp"])


class StoreForm(StoreCreateForm):
    class Meta(StoreCreateForm.Meta):
        fields = ["name", "tagline", "whatsapp", "momo_network", "momo_number", "momo_name", "returns"]
        widgets = {
            **StoreCreateForm.Meta.widgets,
            "momo_number": forms.TextInput(attrs={"type": "tel"}),
            "returns": forms.Textarea(attrs={"rows": 3}),
        }
        help_texts = {"whatsapp": "Customers will use this to message you."}

    def clean_momo_number(self):
        number = self.cleaned_data["momo_number"]
        return clean_phone(number) if number else ""

    def clean(self):
        data = super().clean()
        momo = ["momo_network", "momo_number", "momo_name"]
        # Half-filled payment details could send a customer's money to the wrong place.
        if any(data.get(field) for field in momo):
            for field in momo:
                if not data.get(field) and field not in self.errors:
                    self.add_error(field, "Fill in all three Mobile Money details, or leave them all empty.")
        return data


class DeliveryZoneForm(forms.ModelForm):
    class Meta:
        model = DeliveryZone
        fields = ["name", "fee"]
        widgets = {"fee": forms.NumberInput(attrs={"inputmode": "decimal", "min": "0"})}

    def clean_name(self):
        name = self.cleaned_data["name"]
        same = self.instance.store.zones.filter(name__iexact=name).exclude(pk=self.instance.pk)
        if same.exists():
            raise forms.ValidationError("You already have this area.")
        return name
