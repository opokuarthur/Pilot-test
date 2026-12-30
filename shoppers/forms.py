import re

from django import forms

from accounts.models import clean_email
from stores.phones import clean_phone

from .models import Shopper


class EmailForm(forms.Form):
    email = forms.EmailField(
        label="your email", max_length=254, widget=forms.EmailInput(attrs={"autocomplete": "email", "autofocus": True})
    )

    def clean_email(self):
        return clean_email(self.cleaned_data["email"])


class CodeForm(forms.Form):
    code = forms.CharField(
        label="the 6 numbers we sent you", max_length=20,
        widget=forms.TextInput(attrs={"inputmode": "numeric", "autocomplete": "one-time-code", "autofocus": True}),
    )  # fmt: skip

    def clean_code(self):
        code = re.sub(r"\s", "", self.cleaned_data["code"])
        if not re.fullmatch(r"[0-9]{6}", code):
            raise forms.ValidationError("The code is 6 numbers.")
        return code


class DetailsForm(forms.ModelForm):
    class Meta:
        model = Shopper
        fields = ["name", "phone", "address"]
        widgets = {
            "name": forms.TextInput(attrs={"autocomplete": "name"}),
            "phone": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel"}),
        }

    def clean_phone(self):
        phone = self.cleaned_data["phone"]
        return clean_phone(phone) if phone else ""
