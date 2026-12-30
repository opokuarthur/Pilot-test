from django.db import transaction

from catalog.models import Item, ItemSize

from .models import Store


@transaction.atomic
def delete_store(store):
    """
    Erases a shop with everything in it: items, orders, customers, price requests, reviews and photos.
    The owner's login stays, so they can open another shop.
    """
    # Placing an order locks the size first. So a customer ordering at this very moment either finishes
    # before us, and their order goes too, or waits and hears that the item is gone.
    list(ItemSize.objects.select_for_update().filter(item__store=store).order_by("pk"))
    photos = [item.photo for item in Item.everything.filter(store=store)] + [store.logo, store.cover]
    files = [(photo.storage, photo.name) for photo in photos if photo]
    Store.objects.get(pk=store.pk).delete()
    transaction.on_commit(lambda: [storage.delete(name) for storage, name in files])
