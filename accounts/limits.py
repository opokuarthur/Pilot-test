"""
Limits on how often something can happen, to slow down password guessing, fake orders and spam.

Each limit is a counter in the database, so it holds however many copies of the site are running.
Many phones on one mobile network can share one internet address, so limits by address are generous.
"""

import ipaddress
from datetime import timedelta

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac

from .models import Limit

MINUTE, HOUR = timedelta(minutes=1), timedelta(hours=1)


def visitor_ip(request):
    """The visitor's internet address, or "" if we can't tell. See VISITOR_IP_HEADER in settings."""
    try:
        ip = ipaddress.ip_address(request.META.get(settings.VISITOR_IP_HEADER, ""))
    except ValueError:
        return ""
    if ip.version == 6:  # One home or phone gets a whole block of these, so we count the block.
        return str(ipaddress.ip_network((ip, 64), strict=False))
    return str(ip)


def _key(*about):
    """Scrambled, so the table never holds anyone's email or address."""
    return salted_hmac("accounts.limits", "\n".join(map(str, about)), algorithm="sha256").hexdigest()


def allow(*about, most, within):
    """
    Count one more try. Returns False once there have been more than "most" in this stretch of time.
    It's one database command, so many tries at the same moment are all counted.
    """
    now = timezone.now()
    with connection.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO accounts_limit AS old (key, count, ends_at) VALUES (%s, 1, %s)
            ON CONFLICT (key) DO UPDATE SET
                count = CASE WHEN old.ends_at <= %s THEN 1 ELSE LEAST(old.count + 1, 1000000) END,
                ends_at = CASE WHEN old.ends_at <= %s THEN excluded.ends_at ELSE old.ends_at END
            RETURNING count
            """,
            [_key(*about), now + within, now, now],
        )
        count = cursor.fetchone()[0]
    if count == 1:
        transaction.on_commit(_clean_up, robust=True)
    return count <= most


def forget(*about):
    Limit.objects.filter(key=_key(*about)).delete()


@transaction.atomic
def _clean_up():
    """Counters that have run out are no use to anyone."""
    old = Limit.objects.select_for_update(skip_locked=True).filter(ends_at__lte=timezone.now())
    Limit.objects.filter(pk__in=list(old.values_list("pk", flat=True)[:100])).delete()


def allow_login(email, ip):
    """
    Ten tries for one account from one place, so a stranger's guesses don't lock out the owner.
    The other two limits catch guesses spread over many places, or over many accounts.
    """
    return all([
        allow("login", email, ip, most=10, within=15 * MINUTE),
        allow("login", email, most=50, within=HOUR),
        not ip or allow("login from", ip, most=100, within=HOUR),
    ])  # fmt: skip


def forget_login(email, ip):
    """They got in, or chose a new password, so earlier mistakes don't count."""
    forget("login", email, ip)
    forget("login", email)


def allow_reset(email, ip):
    return (not ip or allow("reset from", ip, most=20, within=HOUR)) and allow("reset", email, most=3, within=HOUR)


def allow_signup(ip):
    return not ip or allow("signup from", ip, most=60, within=HOUR)


def allow_customer(what, store, ip):
    """For orders and price requests. Called where the order is saved, so only real ones are counted."""
    return not ip or (
        allow(what, store.pk, ip, most=20, within=HOUR) and allow(f"{what} from", ip, most=60, within=HOUR)
    )


def allow_photo(store):
    """Photos take up space, and work to shrink, so one account can't fill the server."""
    return allow("photo", store.pk, most=200, within=24 * HOUR)
