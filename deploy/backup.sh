#!/usr/bin/env bash
# LittleHome daily backup: consistent SQLite snapshot + uploads archive.
# Run by littlehome-backup.timer. Environment comes from
# /home/finn/.config/littlehome/littlehome.env.
set -euo pipefail

APP_DIR="${LITTLEHOME_APP_DIR:-/home/finn/littlehome}"
DATA_DIR="${LITTLEHOME_DATA_DIR:?LITTLEHOME_DATA_DIR must be set}"
BACKUP_DIR="$DATA_DIR/backups"
DB_RETENTION_DAYS="${LITTLEHOME_DB_RETENTION_DAYS:-30}"
UPLOADS_RETENTION_DAYS="${LITTLEHOME_UPLOADS_RETENTION_DAYS:-14}"

umask 077
mkdir -p "$BACKUP_DIR"

# 1. Consistent database snapshot (VACUUM INTO, safe while the app is running).
(cd "$APP_DIR" && /usr/bin/node dist-server/cli/backup.js)

# 2. Uploads archive.
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
if [ -d "$DATA_DIR/uploads" ]; then
  tar -czf "$BACKUP_DIR/uploads-$stamp.tar.gz" -C "$DATA_DIR" uploads
fi

# 3. Retention: keep daily DB snapshots for 30 days and uploads archives for 14.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'littlehome-*.db' -mtime +"$DB_RETENTION_DAYS" -delete
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'uploads-*.tar.gz' -mtime +"$UPLOADS_RETENTION_DAYS" -delete

echo "Backup complete: $(date -u +%FT%TZ) (data: $DATA_DIR)"
