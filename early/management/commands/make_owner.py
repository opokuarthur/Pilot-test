from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice

from accounts.models import clean_email


class Command(BaseCommand):
    """
    Gives TapnBuy's owner an account that can see everything. Render's free plan has nowhere to type
    "createsuperuser", so build.sh runs this with an email and password typed in Render's settings.

    It always sets the password. If a stranger had opened an account with the owner's email first, they
    would otherwise get in with the password they chose.
    """

    help = "Creates or updates the owner's account from OWNER_EMAIL and OWNER_PASSWORD."

    def handle(self, *args, **options):
        email, password = clean_email(settings.OWNER_EMAIL), settings.OWNER_PASSWORD
        if not email or not password:
            return self.stdout.write("No owner account: OWNER_EMAIL and OWNER_PASSWORD aren't both set.")
        if len(password) < 12:
            return self.stdout.write("No owner account: OWNER_PASSWORD needs at least 12 characters.")
        User = get_user_model()
        owner = User.objects.filter(email=email).first() or User(email=email)
        owner.is_staff = owner.is_superuser = owner.is_active = True
        owner.email_confirmed_at = owner.email_confirmed_at or timezone.now()
        if not owner.pk or not owner.check_password(password):
            owner.set_password(password)
        owner.save()
        if settings.OWNER_NEW_PHONE:
            TOTPDevice.objects.filter(user=owner).delete()
            self.stdout.write("The owner's phone app is disconnected. Turn OWNER_NEW_PHONE off now.")
        self.stdout.write("The owner's account is ready.")
