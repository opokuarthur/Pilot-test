#!/usr/bin/env bash
# Proves that a backup works, by restoring it into a new, empty database and counting what's inside.
#   RESTORE_URL=postgres://.../some_empty_database BACKUP_PASSWORD=... scripts/restore_check.sh backup.dump.enc
# It refuses a database that already has tables, so it can never overwrite the real one.
set -euo pipefail
: "${RESTORE_URL:?Set RESTORE_URL to an empty database}" "${BACKUP_PASSWORD:?Set BACKUP_PASSWORD}"
file="${1:?Say which backup to check}"
tables=$(psql "$RESTORE_URL" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")
[ "$tables" = 0 ] || { echo "That database isn't empty. Nothing was changed."; exit 1; }
start=$SECONDS
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSWORD -in "$file" \
  | pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname "$RESTORE_URL"
echo "Restored in $((SECONDS - start)) seconds."
for table in accounts_user stores_store catalog_item catalog_storedphoto orders_order orders_orderitem orders_customer; do
  echo "$table $(psql "$RESTORE_URL" -Atc "select count(*) from $table")"
done
