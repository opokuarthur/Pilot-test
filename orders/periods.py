"""The stretch of time that the Sales page adds up, and the one before it to compare with."""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.db.models import Q
from django.utils import timezone

PERIODS = {"today": "Today", "week": "7 days", "month": "30 days", "year": "This year", "all": "All time"}
NAMES = {"today": "today", "week": "last 7 days", "month": "last 30 days", "year": "this year", "all": "all time"}
LENGTHS = {"today": 1, "week": 7, "month": 30}
EARLIEST = date(2020, 1, 1)


@dataclass(frozen=True)
class Period:
    key: str
    first: date | None  # None means since the shop began.
    last: date
    until: datetime | None = None  # Stops part of the way through the last day.

    @property
    def name(self):
        return NAMES.get(self.key) or f"{self.first:%-d %b %Y} to {self.last:%-d %b %Y}"

    @property
    def length(self):
        return (self.last - self.first).days + 1

    @property
    def before(self):
        """
        The same number of days just before. If today is included it isn't over yet, so the one before
        stops at this time of day too. Otherwise every morning would look like bad news.
        """
        if self.first is None:
            return None
        gap = timedelta(days=self.length)
        now = timezone.localtime()
        until = now - gap if self.last == now.date() else None
        return Period("before", self.first - gap, self.last - gap, until)

    def filter(self, field):
        """For a field that holds a moment, such as created_at."""
        found = Q(**{f"{field}__lt": self.until or _midnight(self.last + timedelta(days=1))})
        return found & Q(**{f"{field}__gte": _midnight(self.first)}) if self.first else found

    def filter_days(self, field):
        """For a field that holds only a day."""
        found = Q(**{f"{field}__lte": self.last})
        return found & Q(**{f"{field}__gte": self.first}) if self.first else found


def period(key):
    today = timezone.localdate()
    if key == "year":
        return Period(key, today.replace(month=1, day=1), today)
    return Period(key, today - timedelta(days=LENGTHS[key] - 1) if key in LENGTHS else None, today)


def read_period(query, default):
    """From the page's address. Dates that make no sense give the default."""
    if query.get("from") or query.get("to"):
        try:
            days = sorted(date.fromisoformat(query.get(end, "")) for end in ("from", "to"))
        except ValueError:
            return period(default)
        first, last = (min(max(day, EARLIEST), timezone.localdate()) for day in days)
        return Period("dates", first, last)
    return period(query.get("period") if query.get("period") in PERIODS else default)


def _midnight(day):
    return timezone.make_aware(datetime.combine(day, time.min))
