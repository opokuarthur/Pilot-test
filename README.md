# TapnBuy

Vendors post a photo and a price, get a link, and share it on Instagram, Snapchat, WhatsApp or TikTok. Customers open the link and order, or ask for a better price, without logging in.

- [The plan](docs/PLAN.md): scope, data models and phases
- [Brand guidelines](BRAND_GUIDELINES.md): logo, colours, type and components
- [The prototype](prototype/README.md): what we are building towards

## Set up on a Mac (once)

You need Python 3.12 or 3.13 from [python.org](https://www.python.org/downloads/) and [Postgres.app](https://postgresapp.com). Open Postgres.app and click **Initialize** if it asks.

Run these in Terminal, inside the project folder:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"
```

Open `.env` and paste the key that was printed over `replace-me`. Keep the quotes. Then create the database, its tables and your admin account:

```bash
/Applications/Postgres.app/Contents/Versions/latest/bin/createdb pilot
python manage.py migrate
python manage.py createsuperuser
```

## Every day

```bash
source .venv/bin/activate
python manage.py runserver
```

- Site: http://localhost:8000
- Admin: http://localhost:8000/admin/

Both sites share that address on your computer. To run them apart, as they are online, use two Terminal windows:

```bash
SITE=vendor CUSTOMER_URL=http://127.0.0.1:8001 python manage.py runserver 8000
```

```bash
SITE=customer VENDOR_URL=http://localhost:8000 python manage.py runserver 8001
```

Open vendors at http://localhost:8000 and customers at http://127.0.0.1:8001. The two names differ so that a login on one doesn't replace the login on the other.

After you download new changes with `git pull`, update your packages and database:

```bash
pip install -r requirements.txt
python manage.py migrate
```

Emails are printed in Terminal unless you fill in `BREVO_API_KEY` and `EMAIL_FROM` in `.env`.

Before you commit, run the tests:

```bash
python manage.py test
```

## The test version online

`render.yaml` describes a free test version on [Render](https://render.com), and `build.sh` sets it up. It is for trying things out, not for real orders:

- There are two web addresses, one for vendors (`tapbuy-test`) and one for customers (`tapbuy-shop-test`). Those names on Render keep the old spelling, because changing them would create new sites. They run the same code and share one database.
- "Where buyers come from" credits the last app that brought a visitor to that shop in the past 7 days. The rule, and what it can't know, is at the top of `catalog/sources.py`.
- It sleeps when nobody uses it, so the first visit can take about a minute.
- The free database is deleted after about 30 days. `scripts/backup.sh` saves a copy and `scripts/restore_check.sh` proves it works. See [the backup guide](docs/prelaunch/BACKUP_AND_DISASTER_RECOVERY.md).
- `requirements.lock` holds the exact packages it installs. After changing `requirements.txt`, make it again with Python 3.13: `pip install pip-tools`, then `pip-compile --generate-hashes --strip-extras --allow-unsafe -o requirements.lock requirements.txt`.
- The owner's pages (`/admin/` and `/join/list/`) also ask for a code from an app on the owner's phone. For a lost phone, set `OWNER_NEW_PHONE` to `True` in Render, deploy, then set it back.
- Photos are kept in the database for now (`catalog/storage.py`).
- Emails (order alerts and password resets) are sent once `BREVO_API_KEY` and `EMAIL_FROM` are filled in on both sites.
  Until then they show in Render's logs. If one can't be sent, the logs say why.

## Where things are

| Path | What it holds |
|---|---|
| `config/` | Settings, the main list of URLs, and which pages belong to which site (`sites.py`) |
| `accounts/` | Users, sign-up, login and password reset |
| `stores/` | Each vendor's store, delivery areas and dashboard |
| `catalog/` | Items, sizes, share links, and the pages customers see (`storefront.py`) |
| `orders/` | Checkout, order tracking and the vendor's orders. Stock changes live in `services.py`, sales and profit in `reports.py` |
| `offers/` | Bargaining: price requests, the vendor's answers, private prices |
| `media/` | Photos you upload while testing. Never committed |
| `templates/` | HTML pages |
| `static/` | CSS (colours and sizes in `css/tokens.css`), JavaScript, logos and images |
| `.env` | Your private settings. Never commit this file |
