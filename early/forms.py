from django import forms

from stores.phones import clean_whatsapp
from stores.socials import ACTIVE_CHOICES

from .models import EarlySeller


class EarlyForm(forms.ModelForm):
    sells = forms.MultipleChoiceField(
        label="What do you sell?",
        choices=EarlySeller.Sells.choices,
        widget=forms.CheckboxSelectMultiple,
        error_messages={"required": "Choose at least one."},
    )
    apps = forms.MultipleChoiceField(
        label="Where do you sell now?",
        choices=[*ACTIVE_CHOICES],
        widget=forms.CheckboxSelectMultiple,
        error_messages={"required": "Choose at least one."},
    )
    # People never see this box. Programs that fill in every box give themselves away.
    website = forms.CharField(required=False)

    class Meta:
        model = EarlySeller
        fields = ["name", "shop_name", "whatsapp", "sells", "sells_other", "apps", "page", "town", "hardest"]
        widgets = {
            "name": forms.TextInput(attrs={"autocomplete": "name"}),
            "whatsapp": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel", "placeholder": "055 555 0142"}),
            "sells_other": forms.TextInput(attrs={"placeholder": "Such as candles or phone cases"}),
            "page": forms.TextInput(attrs={"placeholder": "Link or username", "autocapitalize": "none", "autocomplete": "off"}),
            "town": forms.TextInput(attrs={"placeholder": "Madina, Accra"}),
            "hardest": forms.Textarea(attrs={"rows": 3}),
        }
        error_messages = {
            "name": {"required": "Type your name."},
            "shop_name": {"required": "Type your shop's name. The name of your page is fine."},
            "whatsapp": {"required": "Type your WhatsApp number, so we can message you."},
        }
        labels = {
            "name": "Your name",
            "shop_name": "Shop name",
            "sells_other": "What is it?",
            "page": "Your Instagram, TikTok or other page",
            "town": "Where are you?",
            "hardest": "What's the hardest part of selling online?",
        }

    def clean_whatsapp(self):
        return clean_whatsapp(self.cleaned_data["whatsapp"])

    def clean(self):
        data = super().clean()
        if "other" not in data.get("sells", []):
            data["sells_other"] = ""  # They typed something, then changed their mind.
        elif not data.get("sells_other") and "sells_other" not in self.errors:
            self.add_error("sells_other", "Type what you sell.")
        return data

    def save_once(self):
        """A double tap sends the same answers twice, so the second one is dropped."""
        answers = {field: self.cleaned_data[field] for field in self._meta.fields}
        if not EarlySeller.objects.filter(**answers).exists():
            self.save()
