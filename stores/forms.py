from functools import partial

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
    remove_logo = forms.BooleanField(label="remove the logo", required=False)
    remove_cover = forms.BooleanField(label="remove the cover photo", required=False)
    field_order = ["logo", "remove_logo", "colour", "cover", "remove_cover"]
    photos = ["logo", "cover"]

    class Meta(StoreCreateForm.Meta):
        fields = ["logo", "colour", "cover", "name", "tagline", "whatsapp", "momo_network", "momo_number", "momo_name", "returns"]
        widgets = {
            **StoreCreateForm.Meta.widgets,
            "logo": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
            "colour": forms.TextInput(attrs={"type": "color"}),
            "cover": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
            "momo_number": forms.TextInput(attrs={"type": "tel"}),
            "returns": forms.Textarea(attrs={"rows": 3}),
        }
        help_texts = {
            "logo": "Shown at the top of your shop instead of its name. A wide logo on white works best.",
            "colour": "Used for the top strip, the cover and the main buttons in your shop.",
            "cover": "The big photo at the top of your shop. Without one, we show your newest item.",
            "whatsapp": "Customers will use this to message you.",
        }
        error_messages = {
            "logo": {"invalid_image": "We can't read this logo. Choose a JPG or PNG."},
            "cover": {"invalid_image": "We can't read this photo. Choose a JPG or PNG."},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["colour"].required = False
        self.old = {photo: getattr(self.instance, photo).name for photo in self.photos}
        for photo, name in self.old.items():
            if not name:
                del self.fields[f"remove_{photo}"]

    def _clean_photo(self, name):
        photo = self.cleaned_data[name]
        return prepare_photo(photo) if isinstance(photo, UploadedFile) else photo

    def clean_logo(self):
        return self._clean_photo("logo")

    def clean_cover(self):
        return self._clean_photo("cover")

    def clean_colour(self):
        return self.cleaned_data["colour"] or self.instance.colour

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
        for photo in self.photos:
            if self.cleaned_data.get(f"remove_{photo}") and photo not in self.changed_data:
                setattr(self.instance, photo, "")
        store = super().save()
        for photo, old in self.old.items():
            saved = getattr(store, photo)
            if old and old != saved.name:
                transaction.on_commit(partial(saved.storage.delete, old))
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
