"""Adding stock to an item, and deleting one without harming the vendor's past sales."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from accounts.limits import allow

MOST_STOCK = 9999


@transaction.atomic
def add_stock(store, pk, added, cost, key):
    """
    Add new stock, such as {"M": 5}, to what is left. "key" is made when the page opens, so sending
    the same page twice adds it once: the second time returns None.

    When the new ones cost a different price, the item's cost becomes the average of what is in stock.
    Profit then stays right in total, without asking which of them was sold. Past orders keep their cost.
    """
    item = store.items.get(pk=pk)
    # Placing an order locks the sizes too, so a sale at this very moment isn't lost.
    sizes = {size.size.lower(): size for size in item.sizes.select_for_update().order_by("pk")}
    if not allow("add stock", store.pk, pk, key, most=1, within=timedelta(days=2)):
        return None
    left, new = sum(size.stock for size in sizes.values()), sum(added.values())
    for name, count in added.items():
        size = sizes.get(name.lower())
        if size:
            size.stock = min(size.stock + count, MOST_STOCK)
            size.save(update_fields=["stock"])
        else:
            item.sizes.create(size=name, stock=count, position=len(sizes))
    if cost is not None and cost != item.cost:
        item.cost = ((item.cost * left + cost * new) / (left + new)).quantize(Decimal("0.01"))
        item.save(update_fields=["cost"])
    return store.items.prefetch_related("sizes").get(pk=pk)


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
