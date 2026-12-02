#!/usr/bin/env bash
# Nightly database backup for the quiz, keeping 14 days.
# Cron (crontab -e):  30 2 * * * $HOME/landoclock-quiz/app/deploy/backup.sh >> $HOME/landoclock-quiz/logs/backup.log 2>&1
# Restore:  gunzip -c FILE.sql.gz | psql "$DATABASE_URL"
set -euo pipefail

BASE="${QUIZ_BASE:-$HOME/landoclock-quiz}"
ENV_FILE="$BASE/app/apps/api/.env"
DEST="$BASE/backups"
KEEP_DAYS="${KEEP_DAYS:-14}"

set -a; . "$ENV_FILE"; set +a
mkdir -p "$DEST"
chmod 700 "$DEST"

FILE="$DEST/landoclock_quiz-$(date +%F).sql.gz"
pg_dump --no-owner --no-privileges "$DIRECT_URL" | gzip -9 > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"
find "$DEST" -name 'landoclock_quiz-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date -Is) backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
