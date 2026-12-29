from django import forms
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from .models import Item, ItemSize
from .photos import prepare_photo


class ItemForm(forms.ModelForm):
    """
    The post-an-item form.

    Sizes arrive as two matching lists, "size" and "stock", because the vendor
    can add as many as they like. We check those ourselves in _clean_sizes.
    """

    class Meta:
        model = Item
        fields = ["photo", "name", "price", "cost", "description", "old_price", "is_published"]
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
        if not self.instance.pk:
            del self.fields["is_published"]  # A new item is always visible.

        if self.is_bound:
            self.size_rows = list(zip(self.data.getlist("size"), self.data.getlist("stock")))
        elif self.instance.pk:
            self.size_rows = [(row.size, row.stock) for row in self.instance.sizes.all()]
        else:
            self.size_rows = [(ItemSize.ONE_SIZE, 1)]

    def clean_photo(self):
        photo = self.cleaned_data["photo"]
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
        for size, stock in self.size_rows:
            size = size.strip()
            if not size or len(size) > 20:
                raise forms.ValidationError("Each size needs a name of up to 20 characters.")
            if size.lower() in seen:
                raise forms.ValidationError(f"You added size {size} twice.")
            if not (stock.isascii() and stock.isdigit() and int(stock[:6]) <= 9999 and len(stock) <= 6):
                raise forms.ValidationError(f"Enter how many you have in {size}, from 0 to 9999.")
            seen.add(size.lower())
            sizes.append((size, int(stock)))
        if not 1 <= len(sizes) <= 20:
            raise forms.ValidationError("Add between 1 and 20 sizes.")
        return sizes

    @transaction.atomic  # The item and its sizes are saved together, or not at all.
    def save(self):
        item = super().save()
        existing = {row.size.lower(): row for row in item.sizes.all()}
        for position, (size, stock) in enumerate(self.sizes):
            row = existing.pop(size.lower(), None) or ItemSize(item=item)
            row.size, row.stock, row.position = size, stock, position
            row.save()
        for removed in existing.values():
            removed.delete()
        if self.old_photo and self.old_photo != item.photo.name:
            storage, old = item.photo.storage, self.old_photo
            transaction.on_commit(lambda: storage.delete(old))
        return item
