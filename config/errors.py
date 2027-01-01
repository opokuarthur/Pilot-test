"""
Emails us when a page crashes, so we hear it before a vendor tells us.

It says what broke and where in the code. It never holds the address, the form or who was visiting: an
order's private link is in its address, and forms hold names and phone numbers. The full story is in Render's logs.
"""

import logging
import time
import traceback

from django.conf import settings
from django.core.mail import send_mail

HOUR, MOST = 60 * 60, 5


class EmailErrors(logging.Handler):
    sent = {}  # What broke, and when we last said so. Each running copy of the site keeps its own.

    def emit(self, record):
        try:
            now = time.time()
            if not settings.ALERT_EMAIL:
                return
            kind, _, trace = record.exc_info or (None, None, None)
            frames = traceback.extract_tb(trace)
            ours = [each for each in frames if "site-packages" not in each.filename] or frames
            where = f"{ours[-1].filename.rpartition('/')[2]}:{ours[-1].lineno}" if ours else "unknown"
            what = kind.__name__ if kind else "An error"
            for key in [key for key, when in self.sent.items() if now - when > HOUR]:
                del self.sent[key]
            if (what, where) in self.sent or len(self.sent) >= MOST:
                return
            self.sent[what, where] = now
            match = getattr(getattr(record, "request", None), "resolver_match", None)
            words = (
                f"{what} in {where}, on the page called {match.url_name if match else 'unknown'}.\n\n"
                "Open the logs in Render to see all of it. You won't get another email about this one for an hour."
            )
            send_mail(f"TapnBuy: a page broke ({what})", words, None, [settings.ALERT_EMAIL], fail_silently=True)
        except Exception:  # Telling us must never make it worse.
            self.handleError(record)
