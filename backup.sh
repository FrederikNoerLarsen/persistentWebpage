#!/bin/sh
set -eu
TS=$(date -u +%Y%m%d-%H%M%S)
DEST=/backups/persistent-${TS}.sql.gz
pg_dump -h db -U "${POSTGRES_USER}" "${POSTGRES_DB}" | gzip > "${DEST}"
# Retain only the last 30 backups
ls -1t /backups/persistent-*.sql.gz | tail -n +31 | xargs -r rm --
echo "Backup written to ${DEST}"
