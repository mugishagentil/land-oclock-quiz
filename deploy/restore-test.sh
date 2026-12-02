#!/usr/bin/env bash
# Proves the newest backup can actually be restored. Monthly via cron (1st of the month, 03:15).
# Restores into a TEMPORARY database, counts rows, compares with live, then drops the temp copy.
# The live database is only read (row counts), never changed.
set -euo pipefail

BASE="${QUIZ_BASE:-$HOME/landoclock-quiz}"
ENV_FILE="$BASE/app/apps/api/.env"
set -a; . "$ENV_FILE"; set +a

LATEST=$(ls -1t "$BASE"/backups/landoclock_quiz-*.sql.gz 2>/dev/null | head -1)
[ -n "$LATEST" ] || { echo "$(date -Is) RESTORE TEST FAILED: no backups found" >&2; exit 1; }

TMP_DB="landoclock_quiz_restore_test"
cleanup() { sudo -u postgres dropdb --if-exists "$TMP_DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
sudo -u postgres createdb -O landoclock_quiz "$TMP_DB"

TMP_URL="${DIRECT_URL%/*}/$TMP_DB"
gunzip -c "$LATEST" | psql -q -v ON_ERROR_STOP=1 "$TMP_URL" >/dev/null

COUNT_SQL='select (select count(*) from "User")||'\'' users, '\''||(select count(*) from "Quiz")||'\'' quizzes, '\''||(select count(*) from "Player")||'\'' players, '\''||(select count(*) from "Answer")||'\'' answers'\'''
RESTORED=$(psql -At "$TMP_URL" -c "$COUNT_SQL")
LIVE=$(psql -At "$DIRECT_URL" -c "$COUNT_SQL")

echo "$(date -Is) restore test ok: $(basename "$LATEST") → $RESTORED (live now: $LIVE)"
