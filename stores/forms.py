from django import forms
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from catalog.photos import prepare_photo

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
    remove_cover = forms.BooleanField(label="remove the cover photo", required=False)
    field_order = ["cover", "remove_cover"]

    class Meta(StoreCreateForm.Meta):
        fields = ["cover", "name", "tagline", "whatsapp", "momo_network", "momo_number", "momo_name", "returns"]
        widgets = {
            **StoreCreateForm.Meta.widgets,
            "cover": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
            "momo_number": forms.TextInput(attrs={"type": "tel"}),
            "returns": forms.Textarea(attrs={"rows": 3}),
        }
        help_texts = {
            "cover": "The big photo at the top of your shop. Without one, we show your newest item.",
            "whatsapp": "Customers will use this to message you.",
        }
        error_messages = {"cover": {"invalid_image": "We can't read this photo. Choose a JPG or PNG."}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.old_cover = self.instance.cover.name
        if not self.old_cover:
            del self.fields["remove_cover"]

    def clean_cover(self):
        cover = self.cleaned_data["cover"]
        return prepare_photo(cover) if isinstance(cover, UploadedFile) else cover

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

    def save(self):
        if self.cleaned_data.get("remove_cover") and "cover" not in self.changed_data:
            self.instance.cover = ""
        store = super().save()
        if self.old_cover and self.old_cover != store.cover.name:
            storage, old = store.cover.storage, self.old_cover
            transaction.on_commit(lambda: storage.delete(old))
        return store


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
