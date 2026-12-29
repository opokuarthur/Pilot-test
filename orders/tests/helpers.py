import uuid

from catalog.tests.helpers import CatalogTestCase, make_item
from orders.services import place_order


def order(item, **changes):
    """Place an order directly, without going through the web page."""
    details = {
        "size_id": getattr(item.sizes.first(), "pk", None), "quantity": 1, "price_shown": item.price, "form_key": uuid.uuid4(),
        "name": "Efua Test", "phone": "+233555550190", "zone": None, "address": "Near the school", "note": "",
        "payment": "cash", "app": "instagram", **changes,
    }  # fmt: skip
    return place_order(item=item, **details)


class OrderTestCase(CatalogTestCase):
    def setUp(self):
        super().setUp()
        self.item = make_item(self.store, stock=2)
        self.size = self.item.sizes.get()

    def stock(self):
        self.size.refresh_from_db()
        return self.size.stock
