# 1. Architecture

Inspected on 1 January 2027 at commit `205081f`, and brought up to date after the fixes. Everything here was read from the code unless it says otherwise.

## The system

```text
   Customer's phone                      Vendor's phone                 Platform owner
         |                                     |                              |
         | HTTPS                               | HTTPS                        | HTTPS
         v                                     v                              v
  +------------------+              +----------------------------------------------+
  | Customer site    |              | Vendor site                                  |
  | SITE=customer    |              | SITE=vendor: dashboard, sign-up list, /admin |
  +--------+---------+              +-----------------------+----------------------+
           |        the same Django code, two Render web services (Frankfurt)       |
           +-----------------------------+------------------------------------------+
                                         |
              +--------------------------+---------------------------+
              v                                                      v
   +------------------------+                              +-------------------+
   | PostgreSQL (Render)    |                              | Brevo email API   |
   | accounts, shops, items |                              | codes, resets,    |
   | orders, sessions,      |                              | order alerts      |
   | limits, AND photos     |                              +-------------------+
   +------------------------+
```

WhatsApp, Instagram and the other apps are only links a person taps. Nothing is sent to them by our servers.
Mobile Money moves directly between customer and vendor. TapnBuy never holds, moves or sees it.

## Inventory

| Part | What it is |
|---|---|
| Language and framework | Python 3.13, Django 5.2 LTS, server-drawn HTML, plain CSS and JavaScript. No build step for the front end |
| Packages | Django, psycopg, dj-database-url, python-dotenv, Pillow, gunicorn, whitenoise, django-otp. All are used, and locked in `requirements.lock` |
| Database | PostgreSQL through Django's ORM. One hand-written SQL statement (`accounts/limits.py`), with parameters |
| Apps | `accounts` logins and limits, `stores` shops, `catalog` items and photos, `orders`, `offers` price requests, `shoppers` optional customer accounts, `early` the sign-up list |
| Vendor login | Email and password, Django sessions. A customer never gets this kind of account |
| Customer login | Optional. A 6-digit code by email. Kept in a separate table and session key |
| Guest access | A private link with 128 random bits for each order and price request |
| Photos | Re-made as JPEG by us. Kept in the database on the test sites (`PHOTOS_IN_DATABASE`) |
| Email | Brevo's web API. Printed to the log if no key is set |
| Analytics | Our own daily counters. No third-party tracker |
| Payments, subscriptions | None. No payment provider, no billing |
| Background jobs, queues, webhooks | None |
| AI services | None |
| Hosting | Render, region Frankfurt (Germany). Render puts Cloudflare in front |
| Checks | GitHub Actions: tests, lint, migrations, static files, Django's deploy check, known problems in packages |

## Environments

| Environment | State |
|---|---|
| Development | A local `.env` and local PostgreSQL |
| Test (online) | Two free Render services sharing one free database (`render.yaml`) |
| Staging | **Does not exist** |
| Production | **Does not exist.** No domain yet |

Render settings are read by name: `SECRET_KEY`, `DATABASE_URL`, `DEBUG`, `ALLOWED_HOSTS`, `SITE`, `VENDOR_URL`,
`CUSTOMER_URL`, `BREVO_API_KEY`, `EMAIL_FROM`, `OWNER_EMAIL`, `OWNER_PASSWORD`, `CONTACT_EMAIL`, `CONTACT_WHATSAPP`,
`PHOTOS_IN_DATABASE`, `ALERT_EMAIL`, `OWNER_NEW_PHONE`. No value is in the repository. What is actually typed into Render could not be seen: **NOT VERIFIED**.

## How tenants are kept apart

A shop (`Store`) is the tenant. Items, orders, customers, areas, price requests and reviews all point to it.
Every dashboard page goes through `@vendor_page` (`stores/access.py`), which sets `request.store` from the login.
Views look things up only through `request.store`, so an id from another shop gives a 404. The shop is never read from a
form or an address. Isolation is enforced in the application, not by PostgreSQL row-level security. See SECURITY_AUDIT.md.

## Left over in the repository

- `prototype/`: an early static mock-up. Nothing in the app uses it. Safe to remove later.
- `test-2.txt`: the owner's file, not used by the app.
- Other branches of this public repository hold unrelated projects.
