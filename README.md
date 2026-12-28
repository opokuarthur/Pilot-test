# Your Platform (working name)

Vendors post a photo and a price, get a link, and share it on Instagram, Snapchat, WhatsApp or TikTok. Customers open the link and order, or ask for a better price, without logging in.

- [The plan](docs/PLAN.md): scope, data models and phases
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

Before you commit, run the tests:

```bash
python manage.py test
```

## Where things are

| Path | What it holds |
|---|---|
| `config/` | Settings and the main list of URLs |
| `accounts/` | Users and login |
| `templates/` | HTML pages |
| `static/` | CSS, JavaScript and images |
| `.env` | Your private settings. Never commit this file |
