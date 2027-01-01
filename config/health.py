"""For a service that checks we're up. It says nothing about why we're not."""

from datetime import timedelta

from django.core.management import call_command
from django.db import DatabaseError
from django.http import HttpResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from accounts.limits import allow


@never_cache
@require_safe
def healthz(request):
    try:
        # Counting needs the database, so this is the check. Once a day it also clears visits whose cookies have
        # run out, because we have nothing else that runs by itself.
        if allow("tidy", most=1, within=timedelta(days=1)):
            call_command("clearsessions")
    except DatabaseError:
        return HttpResponse("down", status=503, content_type="text/plain")
    return HttpResponse("ok", content_type="text/plain")
