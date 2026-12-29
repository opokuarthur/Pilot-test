"""Deleting an item without harming the vendor's past sales."""

from django.db import transaction
from django.utils import timezone


def is_part_of_history(item):
    return item.order_lines.exists() or item.offers.exists()


@transaction.atomic
def delete_item(store, pk):
    """
    An item nobody has ordered or asked about is erased, photo and all. Otherwise it only
    disappears from the shop and the vendor's list, because past orders, profit and price
    requests still need it.
    """
    item = store.items.get(pk=pk)
    # Placing an order locks the size first too. So a customer ordering at this very moment
    # either finishes before us, and we keep the item, or waits and hears that it's gone.
    list(item.sizes.select_for_update())
    if is_part_of_history(item):
        open_requests = item.offers.filter(status__in=["waiting", "countered", "accepted"])
        open_requests.update(status="declined")
        item.is_published, item.deleted_at = False, timezone.now()
        item.save(update_fields=["is_published", "deleted_at"])
    else:
        storage, photo = item.photo.storage, item.photo.name
        item.delete()
        transaction.on_commit(lambda: storage.delete(photo))
    return item
