"""
Sends our emails through Brevo.

Render's free plan blocks the usual way of sending email (SMTP), so we use Brevo's web
address instead. Django calls this for every email, including password resets.
"""

import json
import logging
from email.utils import parseaddr
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

ADDRESS = "https://api.brevo.com/v3/smtp/email"
SECONDS_TO_WAIT = 5  # Someone may be waiting for their page.

log = logging.getLogger(__name__)


class BrevoBackend(BaseEmailBackend):
    def send_messages(self, messages):
        sent = 0
        for message in messages:
            try:
                self._send(message)
                sent += 1
            except OSError as problem:  # Covers no connection, too slow, and Brevo saying no.
                reason = problem.read(300).decode(errors="replace") if isinstance(problem, HTTPError) else ""
                # Shows in Render's logs. We leave out who it was for.
                log.error("Email not sent: %s %s", problem, reason)
                if not self.fail_silently:
                    raise
        return sent

    def _send(self, message):
        name, address = parseaddr(message.from_email)
        data = {
            "sender": {"name": name, "email": address},
            "to": [{"email": email} for email in message.to],
            "subject": message.subject,
            "textContent": message.body,
        }
        for content, kind in getattr(message, "alternatives", []):
            if kind == "text/html":
                data["htmlContent"] = content
        headers = {"api-key": settings.BREVO_API_KEY, "Content-Type": "application/json", "Accept": "application/json"}
        urlopen(Request(ADDRESS, json.dumps(data).encode(), headers), timeout=SECONDS_TO_WAIT).close()
