"""
Project settings.

Anything secret, or different between your computer and the live site, comes
from environment variables. On your computer they live in the .env file.
"""

import os
from pathlib import Path
from urllib.parse import urlsplit

import dj_database_url
from dotenv import load_dotenv

from config.addresses import full_address

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# os.environ["X"] stops the app at once if X is missing. That is on purpose:
# a clear error is better than running with an unsafe default.
SECRET_KEY = os.environ["SECRET_KEY"]
DEBUG = os.environ.get("DEBUG", "False").lower() == "true"
ALLOWED_HOSTS = [h.strip() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()]
# Render tells the app its own web address.
if os.environ.get("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(os.environ["RENDER_EXTERNAL_HOSTNAME"])

# One website serves everyone: "both", or empty. It can still be split in two. See config/sites.py.
SITE = os.environ.get("SITE", "")
if SITE not in ("", "both", "vendor", "customer"):
    raise ValueError("SITE must be both, vendor, customer or empty.")
SITE = "" if SITE == "both" else SITE
# Ignored on a single website, so an address left over from two websites can't send people away.
VENDOR_URL = full_address(os.environ.get("VENDOR_URL", "")) if SITE else ""
CUSTOMER_URL = full_address(os.environ.get("CUSTOMER_URL", "")) if SITE else ""
# The website's own address, for links in emails: your domain once you have one, until then Render's.
SITE_URL = full_address(os.environ.get("SITE_URL", ""))
OWN_URL = SITE_URL or full_address(os.environ.get("RENDER_EXTERNAL_URL", "")) or "http://localhost:8000"
if SITE_URL:
    ALLOWED_HOSTS.append(urlsplit(SITE_URL).hostname)
# Browsing every shop (Explore shops and Shop all). Off while we focus on sellers. A seller's own link always works.
EXPLORE = os.environ.get("EXPLORE", "False").lower() == "true"

# How people reach us. Each one shows on the Contact page once it is filled in.
CONTACT_EMAIL = os.environ.get("CONTACT_EMAIL", "")
# TapnBuy's own account. See early/management/commands/make_owner.py.
OWNER_EMAIL = os.environ.get("OWNER_EMAIL", "")
OWNER_PASSWORD = os.environ.get("OWNER_PASSWORD", "")
CONTACT_WHATSAPP = os.environ.get("CONTACT_WHATSAPP", "")  # Such as +233555550142.
# Who hears about a crash or a reported shop.
ALERT_EMAIL = os.environ.get("ALERT_EMAIL", "") or OWNER_EMAIL or CONTACT_EMAIL
# For a lost phone: turn on, deploy, then turn off again. See make_owner.py.
OWNER_NEW_PHONE = os.environ.get("OWNER_NEW_PHONE", "False").lower() == "true"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # The 6-digit codes from a phone app that protect the owner's pages. See accounts/owner.py.
    "django_otp",
    "django_otp.plugins.otp_totp",
    # Our apps
    "accounts",
    "stores",
    "catalog",
    "orders",
    "offers",
    "shoppers",
    "early",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.guard.Guard",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django_otp.middleware.OTPMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "config.sites.KeepSitesApart",
    "accounts.owner.OwnerPages",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "config.sites.addresses",
                "shoppers.context.shopper",
            ],
        },
    },
]

DATABASES = {"default": dj_database_url.parse(os.environ["DATABASE_URL"])}

# Our own user model, so people log in with an email address.
AUTH_USER_MODEL = "accounts.User"

LOGIN_URL = "login"
LOGIN_REDIRECT_URL = "dashboard"
LOGOUT_REDIRECT_URL = "home"
PASSWORD_RESET_TIMEOUT = 2 * 60 * 60  # Seconds. The email says 2 hours too.

OTP_TOTP_ISSUER = "TapnBuy"
OTP_ADMIN_HIDE_SENSITIVE_DATA = True

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "Africa/Accra"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"  # Where build.sh gathers them for the live site.

# Photos that vendors upload. They stay on this computer for now.
# At launch they move to Cloudflare R2, because Render deletes local files.
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# The free test version keeps photos in the database instead. See catalog/storage.py.
PHOTOS_IN_DATABASE = os.environ.get("PHOTOS_IN_DATABASE", "False").lower() == "true"

STORAGES = {
    "default": {
        "BACKEND": "catalog.storage.DatabaseStorage"
        if PHOTOS_IN_DATABASE
        else "django.core.files.storage.FileSystemStorage"
    },
    # On the live site, each file gets a new name when it changes, so phones never show an old one.
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        if DEBUG
        else "whitenoise.storage.CompressedManifestStaticFilesStorage"
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# On the live site, use HTTPS only. Render handles HTTPS and tells us with this header.
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^healthz/$"]  # Render asks from inside, without HTTPS.
    # A year. Render always serves HTTPS, on its own address and on ours. We don't speak for subdomains yet.
    SECURE_HSTS_SECONDS = 365 * 24 * 60 * 60

# Where to read a visitor's internet address, for the limits in accounts/limits.py. On Render every visit
# comes through Cloudflare, which writes this header itself. X-Forwarded-For can be faked, so we don't use it.
VISITOR_IP_HEADER = "HTTP_CF_CONNECTING_IP" if os.environ.get("RENDER_EXTERNAL_HOSTNAME") else "REMOTE_ADDR"

SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG

# Emails go out through Brevo once both of these are set. Until then, they are printed in the Terminal.
BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "").strip()
EMAIL_FROM = os.environ.get("EMAIL_FROM", "").strip()  # The sender address you confirmed in Brevo.
if BREVO_API_KEY and EMAIL_FROM:
    EMAIL_BACKEND = "config.email.BrevoBackend"
    DEFAULT_FROM_EMAIL = f"TapnBuy <{EMAIL_FROM}>"
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
# Whether people really get our emails. If not, nobody is made to confirm theirs. On your computer, the Terminal counts.
EMAIL_READY = DEBUG or bool(BREVO_API_KEY and EMAIL_FROM)

# "Sign up with Google" shows once both are set. See docs/GOOGLE_SIGN_IN.md.
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()

# Without this, Django hides the reason for an error on the live site. This sends it to Render's logs.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "logs": {"class": "logging.StreamHandler", "filters": ["live"]},
        "email": {"class": "config.errors.EmailErrors", "filters": ["live"]},
    },
    "filters": {"live": {"()": "django.utils.log.RequireDebugFalse"}},
    "loggers": {
        "django.request": {"handlers": ["logs", "email"], "level": "ERROR"},
        "django.security": {"handlers": ["logs"], "level": "WARNING"},
    },
}
