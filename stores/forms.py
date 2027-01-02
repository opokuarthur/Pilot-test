from functools import partial

from django import forms
from django.conf import settings
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from accounts.forms import PasswordField, check_password, password_help
from accounts.limits import HOUR, allow, allow_photo
from catalog.kinds import OTHER
from catalog.models import Item
from catalog.photos import prepare_photo

from .models import DeliveryZone, Store
from .phones import clean_phone, clean_whatsapp
from .socials import ACTIVE_CHOICES, SOCIALS, clean_handle, profile_link
from .themes import THEME_CHOICES

PAYMENT = ["momo_network", "momo_number", "momo_name", "momo_only"]


class DetailsForm(forms.ModelForm):
    """What the setup steps and the Store page share."""

    most_active = forms.MultipleChoiceField(choices=ACTIVE_CHOICES, required=False)
    sells = forms.MultipleChoiceField(
        choices=Item.Category.choices, widget=forms.CheckboxSelectMultiple, required=False,
        error_messages={"required": "Choose at least one."},
    )  # fmt: skip

    class Meta:
        model = Store
        fields = ["name", "sells", "sells_other", *PAYMENT, "whatsapp", *SOCIALS, "most_active", "is_listed"]
        widgets = {
            "whatsapp": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel", "placeholder": "055 555 0142"}),
            "momo_number": forms.TextInput(attrs={"type": "tel"}),
            "sells_other": forms.TextInput(attrs={"placeholder": "Such as candles or books"}),
        }
        labels = {"sells_other": "What is it?"}
        help_texts = {
            "momo_only": "No cash on delivery. Customers send the money first, then you send the order.",
            "is_listed": "Anyone browsing TapnBuy can find you. Your orders, customers and numbers stay private.",
        }

    def clean_sells(self):
        return ",".join(self.cleaned_data["sells"])

    def _clean_other(self, data):
        if OTHER not in data.get("sells", "").split(","):
            data["sells_other"] = ""  # They typed something, then changed their mind.
        elif not data.get("sells_other") and "sells_other" not in self.errors:
            self.add_error("sells_other", "Tell us what you sell.")

    def clean_whatsapp(self):
        number = self.cleaned_data["whatsapp"]
        return clean_whatsapp(number) if number else ""

    def clean_momo_number(self):
        number = self.cleaned_data["momo_number"]
        return clean_phone(number) if number else ""

    def _clean_momo(self, data):
        momo = ["momo_network", "momo_number", "momo_name"]
        # Half-filled payment details could send a customer's money to the wrong place.
        if any(data.get(field) for field in momo):
            for field in momo:
                if not data.get(field) and field not in self.errors:
                    self.add_error(field, "Fill in all three Mobile Money details, or leave them all empty.")
        elif data.get("momo_only") and not any(field in self.errors for field in momo):
            self.add_error("momo_only", "Add your Mobile Money details first, so customers can pay you.")

    def clean(self):
        data = super().clean()
        self._clean_momo(data)
        self._clean_other(data)
        for app, (label, _, _) in SOCIALS.items():
            try:
                data[app] = clean_handle(app, data[app]) if data.get(app) else ""
            except forms.ValidationError as error:
                self.add_error(app, error)
            else:
                if app in data.get("most_active", []) and not data[app] and app not in self.errors:
                    self.add_error(app, f"You ticked {label}. Paste your {label} link too.")
        if not data.get("whatsapp") and "whatsapp" not in self.errors:
            if "whatsapp" in data.get("most_active", []):
                self.add_error("whatsapp", "You ticked WhatsApp. Add your number too.")
            elif not any(data.get(app) or app in self.errors for app in SOCIALS):
                self.add_error("most_active", "Add at least one, so your customers can reach you.")
        return data

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial["sells"] = self.instance.kinds
        if not settings.EXPLORE:
            del self.fields["is_listed"]  # Nowhere to be listed. Their earlier answer stays saved.
        for app in SOCIALS:
            # Links are longer than what we keep. See clean_handle.
            attrs = {"placeholder": "Paste your link", "inputmode": "url", "autocapitalize": "none", "autocomplete": "off", "spellcheck": "false"}
            widget = forms.TextInput(attrs=attrs)
            self.fields[app] = forms.CharField(label=SOCIALS[app][0], max_length=300, required=False, widget=widget)
            saved = self.initial.get(app) or ""
            if saved:
                self.initial[app] = profile_link(app, saved)
        self.fields["whatsapp"] = forms.CharField(
            label="WhatsApp", max_length=300, required=False, widget=self.fields["whatsapp"].widget
        )
        self.fields["whatsapp"].widget.attrs.pop("maxlength", None)

    @property
    def plain_fields(self):
        return [field for field in self if field.name not in ("sells", "sells_other", "whatsapp", "most_active", "password", *SOCIALS, *PAYMENT)]

    @property
    def payment_fields(self):
        return [self[name] for name in PAYMENT]

    @property
    def social_rows(self):
        """Each app's box and its "most active" tick, side by side."""
        ticked = self["most_active"].value() or []
        links = {way["app"]: way["url"] for way in self.instance.contacts()} if self.instance.pk and not self.is_bound else {}
        return [
            {"app": app, "label": label, "field": self[app], "ticked": app in ticked, "link": links.get(app)}
            for app, label in ACTIVE_CHOICES
        ]


class StoreForm(DetailsForm):
    # Whoever changes where the money goes could take every customer's payment.
    password = PasswordField(
        label="your password", required=False, help_text="Only needed to change your Mobile Money details."
    )

    class Meta(DetailsForm.Meta):
        fields = [
            "name", "sells", "sells_other", *PAYMENT, "whatsapp", *SOCIALS, "most_active", "returns", "email_alerts", "is_listed",
        ]  # fmt: skip
        widgets = {
            **DetailsForm.Meta.widgets,
            "returns": forms.Textarea(attrs={"rows": 3}),
        }
        help_texts = {
            "momo_only": "No cash on delivery. Customers send the money first, then you send the order.",
            "is_listed": "Anyone browsing TapnBuy can find you. Your orders, customers and numbers stay private.",
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        owner, self.paid_to = self.instance.owner, self.instance.momo
        if not self.instance.momo_number:
            del self.fields["password"]  # Nothing to protect yet.
        elif not owner.has_usable_password():
            self.fields["password"].help_text = password_help(owner)
        when = "" if owner.email_confirmed_at else " once you've confirmed it"
        self.fields["email_alerts"].label = "Email me new orders, price requests and payments"
        self.fields["email_alerts"].help_text = f"We send them to {owner.email}{when}."

    def clean(self):
        data = super().clean()
        momo = tuple(data.get(field) for field in ["momo_network", "momo_number", "momo_name"])
        if "password" in self.fields and momo != self.paid_to:
            try:
                check_password(self.instance.owner, data.get("password", ""))
            except forms.ValidationError as error:
                self.add_error("password", error)
        return data

    @property
    def payment_fields(self):
        return [*super().payment_fields, *([self["password"]] if "password" in self.fields else [])]


class StoreCreateForm(DetailsForm):
    """
    Opening a shop, in four steps. It's one form: setup.js shows a step at a time, so a shop is never half made.
    Only the name, what they sell and one way to reach them are needed. The rest can wait.
    """

    STEPS = [
        ["name", "sells", "sells_other", "tagline", "logo"],
        ["whatsapp", *SOCIALS, "most_active"],
        PAYMENT,
        ["is_listed", "email_alerts"],
    ]

    class Meta(DetailsForm.Meta):
        fields = ["name", "sells", "sells_other", "tagline", "logo", *PAYMENT, "whatsapp", *SOCIALS, "most_active", "is_listed", "email_alerts"]
        widgets = {
            **DetailsForm.Meta.widgets,
            "tagline": forms.TextInput(attrs={"placeholder": "Everyday dresses, sent across Accra"}),
            "logo": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
        }
        error_messages = {
            "name": {"required": "Give your shop a name."},
            "logo": {"invalid_image": "We can't read this logo. Choose a JPG or PNG."},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["sells"].required = True

    def clean_logo(self):
        logo = self.cleaned_data["logo"]
        if not isinstance(logo, UploadedFile):
            return logo
        # There's no shop to count for yet, so this counts for the person.
        if not allow("first logo", self.instance.owner_id, most=30, within=24 * HOUR):
            raise forms.ValidationError("That's a lot of photos for one day. You can add your logo later.")
        return prepare_photo(logo)

    @property
    def first_step(self):
        """The step to open: the first one with something to fix."""
        return next((number for number, names in enumerate(self.STEPS) if any(name in self.errors for name in names)), 0)


class LookForm(forms.ModelForm):
    """The Customise page. The preview uses it too, to check settings that aren't saved yet."""

    remove_logo = forms.BooleanField(label="remove the logo", required=False)
    remove_cover = forms.BooleanField(label="remove the cover photo", required=False)
    photos = ["logo", "cover"]

    class Meta:
        model = Store
        fields = ["theme", "colour", "headline", "tagline", "cover", "logo"]
        photo = {"accept": "image/jpeg,image/png,image/webp"}
        widgets = {
            "colour": forms.TextInput(attrs={"type": "color"}),
            "headline": forms.TextInput(attrs={"placeholder": "New in"}),
            "tagline": forms.TextInput(attrs={"placeholder": "Everyday pieces, sent across Accra"}),
            "cover": forms.FileInput(attrs=photo),
            "logo": forms.FileInput(attrs=photo),
        }
        help_texts = {
            "headline": "A few words, such as “New in” or “Weekend sale”.",
            "cover": "The big photo at the top. Without one, we show your newest item.",
            "logo": "Shown instead of your shop's name. A wide logo on white works best.",
        }
        error_messages = {
            "logo": {"invalid_image": "We can't read this logo. Choose a JPG or PNG."},
            "cover": {"invalid_image": "We can't read this photo. Choose a JPG or PNG."},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["theme"] = forms.ChoiceField(
            choices=THEME_CHOICES, widget=forms.RadioSelect, required=False, initial=self.instance.look
        )
        self.initial["theme"] = self.instance.look
        self.fields["colour"].required = False
        self.old = {photo: getattr(self.instance, photo).name for photo in self.photos}
        for photo, name in self.old.items():
            if not name:
                del self.fields[f"remove_{photo}"]

    def _clean_photo(self, name):
        photo = self.cleaned_data[name]
        if isinstance(photo, UploadedFile) and not allow_photo(self.instance):
            raise forms.ValidationError("That's a lot of photos for one day. Please try again tomorrow.")
        return prepare_photo(photo) if isinstance(photo, UploadedFile) else photo

    def clean_logo(self):
        return self._clean_photo("logo")

    def clean_cover(self):
        return self._clean_photo("cover")

    def clean_colour(self):
        colour = self.cleaned_data["colour"] or self.instance.colour
        # Checked here, before it reaches the store, because the preview draws whatever is there.
        Store._meta.get_field("colour").run_validators(colour)
        return colour

    def clean_theme(self):
        return self.cleaned_data["theme"] or self.instance.theme

    def remove_ticked(self):
        for photo in self.photos:
            if self.cleaned_data.get(f"remove_{photo}") and photo not in self.changed_data:
                setattr(self.instance, photo, "")

    def save(self):
        self.remove_ticked()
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
