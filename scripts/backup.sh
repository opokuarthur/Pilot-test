#!/usr/bin/env bash
# Saves one encrypted copy of the whole database, photos included while they live there.
#   BACKUP_URL=postgres://... BACKUP_PASSWORD=... scripts/backup.sh /folder/to/keep/it
# It only reads the database. Run it with pg_dump of the same version as the server, or newer.
set -euo pipefail
: "${BACKUP_URL:?Set BACKUP_URL to the database to copy}" "${BACKUP_PASSWORD:?Set BACKUP_PASSWORD, and keep it somewhere safe}"
umask 077 # Only you can read the file.
file="${1:?Say which folder to save it in}/tapnbuy-$(date -u +%Y-%m-%d-%H%M).dump.enc"
trap 'rm -f "$file.part"' EXIT
pg_dump --format=custom --no-owner --no-privileges "$BACKUP_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSWORD -out "$file.part"
mv "$file.part" "$file"
echo "Saved $file ($(du -h "$file" | cut -f1)). Keep it somewhere other than Render."
