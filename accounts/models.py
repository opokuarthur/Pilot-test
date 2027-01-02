from datetime import timedelta
from math import ceil

from django.conf import settings
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone


def clean_email(email):
    """Treat Ama@Gmail.com and ama@gmail.com as the same person."""
    return (email or "").strip().lower()


class UserManager(BaseUserManager):
    """Creates users with an email address instead of a username."""

    def create_user(self, email, password=None, **extra_fields):
        email = clean_email(email)
        if not email:
            raise ValueError("A user needs an email address.")
        user = self.model(email=email, **extra_fields)
        user.set_password(password)  # Stores a scrambled hash, never the real password.
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields["is_staff"] = True
        extra_fields["is_superuser"] = True
        return self.create_user(email, password, **extra_fields)

    def get_by_natural_key(self, email):
        """Django calls this at login, so capital letters don't lock anyone out."""
        return self.get(email=clean_email(email))


def a_week_from_now():
    return timezone.now() + timedelta(days=7)


class User(AbstractUser):
    """
    A person who can log in: a vendor, or us as admins.

    Customers are not users. They order with a name and phone number, and may have a shoppers.Shopper.
    """

    username = None
    email = models.EmailField("email address", unique=True)
    phone = models.CharField("phone number", max_length=20, blank=True)
    # Empty until they type the code we emailed, or Google vouches for it. See confirm.py and google.py.
    email_confirmed_at = models.DateTimeField("email confirmed", null=True, blank=True)
    # They can put it off until then. After that, the dashboard asks first. See stores/access.py.
    confirm_by = models.DateTimeField("confirm email by", default=a_week_from_now, null=True, blank=True)
    # Google's number for them, if they use Google. See google.py.
    google_id = models.CharField("Google account", max_length=255, unique=True, null=True, blank=True, editable=False)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    objects = UserManager()

    def save(self, *args, **kwargs):
        self.email = clean_email(self.email)
        super().save(*args, **kwargs)

    def confirm_email(self):
        if not self.email_confirmed_at:
            self.email_confirmed_at = timezone.now()
            self.save(update_fields=["email_confirmed_at"])

    @property
    def must_confirm(self):
        """Their week is over. Never when we can't send email, because then nobody could get back in."""
        late = self.confirm_by and self.confirm_by <= timezone.now()
        return bool(settings.EMAIL_READY and not self.email_confirmed_at and late)

    @property
    def days_to_confirm(self):
        """Whole days left, rounded up, so the last day says 1."""
        if self.email_confirmed_at or not self.confirm_by or not settings.EMAIL_READY:
            return 0
        return max(0, ceil((self.confirm_by - timezone.now()) / timedelta(days=1)))

    def __str__(self):
        return self.email


class Limit(models.Model):
    """How many times something has happened lately. See accounts/limits.py."""

    key = models.CharField(max_length=64, unique=True)
    count = models.PositiveIntegerField()
    ends_at = models.DateTimeField(db_index=True)
