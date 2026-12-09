#!/usr/bin/env bash
# Dump the Dental Clinic MySQL database to a gzip file and prune old dumps.
#
# Usage: deploy/vps/backup.sh
#   BACKUP_DIR             destination folder (default: deploy/vps/backups)
#   BACKUP_RETENTION_DAYS  dumps older than this are deleted (default: 14)
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
backup_dir="${BACKUP_DIR:-$script_dir/backups}"
retention_days="${BACKUP_RETENTION_DAYS:-14}"

if ! [[ "$retention_days" =~ ^[0-9]+$ ]]; then
  echo "BACKUP_RETENTION_DAYS must be a non-negative integer" >&2
  exit 2
fi

umask 077
mkdir -p "$backup_dir"

target="$backup_dir/dental-clinic-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
partial="$target.partial"
trap 'rm -f "$partial"' EXIT

# The password is read inside the container, so it never appears in host process lists.
# --databases + --add-drop-database: a restore drops and recreates the whole schema,
# so tables added by newer Flyway migrations cannot survive a rollback.
docker compose -f "$script_dir/compose.yaml" exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --triggers --no-tablespaces --add-drop-database --databases "$MYSQL_DATABASE"' |
  gzip >"$partial"

mv "$partial" "$target"
find "$backup_dir" -maxdepth 1 -type f -name 'dental-clinic-*.sql.gz' -mtime "+$retention_days" -delete
# Leftovers from runs killed before the trap could clean up.
find "$backup_dir" -maxdepth 1 -type f -name 'dental-clinic-*.sql.gz.partial' -mmin +60 -delete

echo "$target"
