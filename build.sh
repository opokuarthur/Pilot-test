#!/usr/bin/env bash
# Render runs this each time it puts a new version online.
set -o errexit

pip install -r requirements.txt
python manage.py collectstatic --no-input
python manage.py migrate
