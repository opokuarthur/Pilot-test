from functools import wraps

from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect
from django.views.decorators.cache import never_cache

from .models import Store


def vendor_page(view):
    """
    Guard for every dashboard page.

    It makes sure someone is logged in, then sets request.store to THEIR store.
    Views must get their data through request.store, so one vendor can never
    reach another vendor's records.
    """

    @wraps(view)
    @never_cache  # After logging out, the back button must not show private pages.
    @login_required
    def wrapper(request, *args, **kwargs):
        request.store = Store.objects.filter(owner=request.user).first()
        if request.store is None:
            return redirect("store_create")
        return view(request, *args, **kwargs)

    return wrapper
