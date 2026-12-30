import re
from urllib.parse import quote

from django.core.exceptions import ValidationError


def clean_phone(value):
    """
    Save every phone number in one form: 055 555 0142 becomes +233555550142.

    WhatsApp links need this form, and it stops one person looking like two.
    """
    digits = re.sub(r"\D", "", value)
    if len(digits) == 10 and digits.startswith("0"):
        return "+233" + digits[1:]
    if len(digits) == 12 and digits.startswith("233"):
        return "+" + digits
    if value.strip().startswith("+") and not digits.startswith("233") and 8 <= len(digits) <= 15:
        return "+" + digits  # A number from another country.
    raise ValidationError("Enter a phone number like 055 555 0142.")


def whatsapp_link(number, message):
    """A link that opens a WhatsApp chat with the message already typed, if there is one."""
    return f"https://wa.me/{number.lstrip('+')}" + (f"?text={quote(message)}" if message else "")
