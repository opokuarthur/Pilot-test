#!/usr/bin/env bash
# Render runs this each time it puts a new version online.
set -o errexit

pip install --require-hashes -r requirements.lock
python manage.py collectstatic --no-input

# Both sites share one database, so only one of them updates it.
if [ "$SITE" != "customer" ]; then
  python manage.py migrate
  python manage.py make_owner
  python manage.py clearsessions # Forgets visitors whose cookies have run out.
fi
