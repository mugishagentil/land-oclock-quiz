#!/usr/bin/env bash
# Database backups for the quiz. Nothing in the live database is ever changed by this script.
#
#   backup.sh              nightly backup (cron 02:30)
#   backup.sh predeploy    extra backup taken by deploy.sh before migrations
#
# Keeps:  daily + pre-deploy backups for 60 days
#         the first backup of every month in backups/monthly/ FOREVER
# Restore (into a NEW database first, then compare):
#   gunzip -c FILE.sql.gz | psql "postgresql://…/new_db"
set -euo pipefail

BASE="${QUIZ_BASE:-$HOME/landoclock-quiz}"
ENV_FILE="$BASE/app/apps/api/.env"
DEST="$BASE/backups"
MONTHLY="$DEST/monthly"
KEEP_DAYS="${KEEP_DAYS:-60}"
KIND="${1:-daily}"

set -a; . "$ENV_FILE"; set +a
mkdir -p "$DEST" "$MONTHLY"
chmod 700 "$DEST" "$MONTHLY"

if [ "$KIND" = "predeploy" ]; then
  FILE="$DEST/landoclock_quiz-$(date +%F-%H%M)-predeploy.sql.gz"
else
  FILE="$DEST/landoclock_quiz-$(date +%F).sql.gz"
fi

pg_dump --no-owner --no-privileges "$DIRECT_URL" | gzip -9 > "$FILE.tmp"
# a dump with no tables means something is wrong: keep the old files, fail loudly.
# (count rather than grep -q: -q stops reading early, gunzip then dies of SIGPIPE and
# pipefail turns a good dump into a "failure" once the dump is bigger than the pipe buffer)
TABLES=$(gunzip -c "$FILE.tmp" | grep -c 'CREATE TABLE' || true)
if [ "${TABLES:-0}" -eq 0 ]; then
  rm -f "$FILE.tmp"
  echo "$(date -Is) BACKUP FAILED: dump contains no tables" >&2
  exit 1
fi
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"

# Monthly copy kept forever: the first successful backup of each month
MONTH_FILE="$MONTHLY/landoclock_quiz-$(date +%Y-%m).sql.gz"
if [ ! -f "$MONTH_FILE" ]; then
  cp "$FILE" "$MONTH_FILE"
  chmod 600 "$MONTH_FILE"
fi

# Only the dated daily/pre-deploy files expire; monthly/ is never touched
find "$DEST" -maxdepth 1 -name 'landoclock_quiz-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date -Is) backup ok ($KIND): $FILE ($(du -h "$FILE" | cut -f1))"
