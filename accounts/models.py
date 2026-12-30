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


class User(AbstractUser):
    """
    A person who can log in: a vendor, or us as admins.

    Customers are not users. They order with a name and phone number, and may have a shoppers.Shopper.
    """

    username = None
    email = models.EmailField("email address", unique=True)
    phone = models.CharField("phone number", max_length=20, blank=True)
    # Empty until they open the link we emailed. See confirm.py.
    email_confirmed_at = models.DateTimeField("email confirmed", null=True, blank=True)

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

    def __str__(self):
        return self.email


class Limit(models.Model):
    """How many times something has happened lately. See accounts/limits.py."""

    key = models.CharField(max_length=64, unique=True)
    count = models.PositiveIntegerField()
    ends_at = models.DateTimeField(db_index=True)
