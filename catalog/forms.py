import uuid
from itertools import zip_longest

from django import forms
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from accounts.limits import allow_photo

from . import kinds
from .models import Item, ItemSize
from .photos import prepare_photo
from .services import MOST_STOCK


class ItemForm(forms.ModelForm):
    """
    The post-an-item form.

    Sizes arrive as matching lists, "size", "stock" and "was" (the stock when the page opened), because the vendor
    can add as many as they like. We check those ourselves in _clean_sizes.
    """

    class Meta:
        model = Item
        fields = ["photo", "name", "category", "price", "cost", "description", "old_price", "can_bargain", "is_published"]
        money = {"inputmode": "decimal", "step": "0.01"}
        widgets = {
            # Naming the types makes iPhones send a normal JPG.
            "photo": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
            "name": forms.TextInput(attrs={"placeholder": "Black shirt"}),
            "price": forms.NumberInput(attrs={**money, "min": "1"}),
            "cost": forms.NumberInput(attrs={**money, "min": "0"}),
            "old_price": forms.NumberInput(attrs={**money, "min": "0"}),
            "description": forms.Textarea(attrs={"rows": 3}),
        }
        error_messages = {
            "photo": {
                "required": "Add a photo first.",
                "invalid_image": "We can't read this photo. Choose a JPG or PNG.",
            }
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.old_photo = self.instance.photo.name if self.instance.pk else ""
        store = self.instance.store
        names = [(key, kinds.capital(store.sells_other) or name if key == kinds.OTHER else name) for key, name in Item.Category.choices]
        theirs = [each for each in names if each[0] in store.kinds]
        rest = [each for each in names if each[0] not in store.kinds]
        groups = [("What you sell", theirs), ("Everything else", rest)] if theirs and rest else names
        self.fields["category"].choices = [("", "Choose one"), *groups]
        self.fields["category"].required = True  # It decides which sizes we offer.
        self.fields["category"].error_messages["required"] = "Choose what kind of item it is."
        if not self.instance.pk:
            del self.fields["is_published"]  # A new item is always visible.
            # Sellers often post several of a kind in a row, so the last one is the best guess.
            last = store.items.values_list("category", flat=True).first()
            self.initial["category"] = store.kinds[0] if len(store.kinds) == 1 else last or ""
        elif self.instance.taken_down:
            del self.fields["is_published"]

        if self.is_bound:
            lists = [self.data.getlist(name) for name in ("size", "stock", "was")]
            self.size_rows = list(zip_longest(*lists, fillvalue=""))
        elif self.instance.pk:
            self.size_rows = [(row.size, row.stock, row.stock) for row in self.instance.sizes.all()]
        else:
            self.size_rows = [(ItemSize.ONE_SIZE, 1, "")]

    def clean_photo(self):
        photo = self.cleaned_data["photo"]
        if isinstance(photo, UploadedFile) and not allow_photo(self.instance.store):
            raise forms.ValidationError("That's a lot of photos for one day. Please add more tomorrow.")
        return prepare_photo(photo) if isinstance(photo, UploadedFile) else photo

    def clean(self):
        data = super().clean()
        price, old_price = data.get("price"), data.get("old_price")
        if price and old_price and old_price <= price:
            self.add_error("old_price", "The old price must be higher than the selling price.")
        self.sizes = self._clean_sizes()
        return data

    def _clean_sizes(self):
        sizes, seen = [], set()
        for size, stock, was in self.size_rows:
            size = size.strip()
            if not size or len(size) > 20 or not size.isprintable():
                raise forms.ValidationError("Each size needs a name of up to 20 characters.")
            if size.lower() in seen:
                raise forms.ValidationError(f"You added size {size} twice.")
            if not (stock.isascii() and stock.isdigit() and int(stock[:6]) <= 9999 and len(stock) <= 6):
                raise forms.ValidationError(f"Enter how many you have{kinds.of_size(size)}, from 0 to 9999.")
            seen.add(size.lower())
            was = int(was) if was.isascii() and was.isdigit() and len(was) <= 6 else None
            sizes.append((size, int(stock), was))
        if not 1 <= len(sizes) <= 20:
            raise forms.ValidationError("Add between 1 and 20 sizes.")
        return sizes

    @transaction.atomic  # The item and its sizes are saved together, or not at all.
    def save(self):
        item = super().save()
        existing = {row.size.lower(): row for row in item.sizes.select_for_update().order_by("pk")}
        order = kinds.in_order([size for size, _, _ in self.sizes])
        for size, stock, was in self.sizes:
            row = existing.pop(size.lower(), None) or ItemSize(item=item)
            if row.pk and was is not None:
                # Someone may have ordered while the vendor had this page open. So we
                # apply the vendor's change to today's stock, and don't overwrite it.
                stock = max(0, row.stock + stock - was)
            row.size, row.stock, row.position = size, stock, order.index(size)
            row.save()
        for removed in existing.values():
            removed.delete()
        if self.old_photo and self.old_photo != item.photo.name:
            storage, old = item.photo.storage, self.old_photo
            transaction.on_commit(lambda: storage.delete(old))
        return item


class RestockForm(forms.Form):
    """New stock coming in: how many of each size, and what they cost if that has changed."""

    cost = forms.DecimalField(
        label="what each new one cost you (GH₵)", max_digits=8, decimal_places=2, min_value=0, required=False,
        help_text="Change this only if the price you paid is different this time.",
        widget=forms.NumberInput(attrs={"inputmode": "decimal", "step": "0.01", "min": "0"}),
    )  # fmt: skip
    new_size = forms.CharField(label="A new size", max_length=20, required=False)
    new_count = forms.IntegerField(label="How many", min_value=0, max_value=MOST_STOCK, required=False)
    key = forms.UUIDField(widget=forms.HiddenInput)

    def __init__(self, item, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial.update(cost=item.cost, key=uuid.uuid4())
        self.sizes = {f"add_{size.pk}": size for size in item.sizes.all()}
        self.has_sizes = not any(size.size == ItemSize.ONE_SIZE for size in self.sizes.values())
        for name, size in self.sizes.items():
            attrs = {"inputmode": "numeric", "placeholder": "0", "data-left": size.stock}
            self.fields[name] = forms.IntegerField(
                label=size.size, min_value=0, max_value=MOST_STOCK, required=False, widget=forms.NumberInput(attrs=attrs)
            )

    def size_rows(self):
        return [{"field": self[name], "size": size} for name, size in self.sizes.items()]

    def clean(self):
        data = super().clean()
        added = {size.size: data[name] for name, size in self.sizes.items() if data.get(name)}
        for name, size in self.sizes.items():
            if size.stock + (data.get(name) or 0) > MOST_STOCK:
                self.add_error(name, f"You can have up to {MOST_STOCK:,} of a size.")

        new_size, new_count = data.get("new_size", "").strip(), data.get("new_count")
        if self.has_sizes and (new_size or new_count):
            if not new_size.isprintable() or not new_size or not new_count:
                self.add_error("new_size", "Enter the new size and how many came.")
            elif new_size.lower() in {size.size.lower() for size in self.sizes.values()}:
                self.add_error("new_size", f"You already have size {new_size}. Add to it above.")
            elif len(self.sizes) >= 20:
                self.add_error("new_size", "An item can have up to 20 sizes.")
            else:
                added[new_size] = new_count
        if not added and not self.errors:
            raise forms.ValidationError("Enter how many came in.")
        data["added"] = added
        return data
