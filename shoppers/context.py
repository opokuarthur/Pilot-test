from django.utils.functional import SimpleLazyObject

from .signin import find_shopper


def shopper(request):
    """Who is signed in as a customer, for every template. Looked up only if the page asks."""
    return {"shopper": SimpleLazyObject(lambda: find_shopper(request))}
