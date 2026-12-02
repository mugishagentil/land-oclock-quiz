#!/usr/bin/env bash
# Every 5 minutes (cron): is the API up and connected to the database?
# Two failures in a row → restart the API with PM2. Writes to logs/health.log only on problems.
set -uo pipefail

BASE="${QUIZ_BASE:-$HOME/landoclock-quiz}"
ENV_FILE="$BASE/app/apps/api/.env"
STATE="$BASE/logs/.health-failures"
API_PORT=$(grep -E '^API_PORT=' "$ENV_FILE" | cut -d= -f2 | tr -d '"')
API_PORT="${API_PORT:-4100}"
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

if curl -fsS --max-time 8 "http://127.0.0.1:$API_PORT/api/health?db=1" 2>/dev/null | grep -q '"db":"up"'; then
  [ -f "$STATE" ] && { echo "$(date -Is) recovered"; rm -f "$STATE"; }
  exit 0
fi

FAILS=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 ))
echo "$FAILS" > "$STATE"
echo "$(date -Is) health check failed ($FAILS in a row)"
if [ "$FAILS" -ge 2 ]; then
  echo "$(date -Is) restarting landoclock-quiz-api"
  pm2 restart landoclock-quiz-api --update-env >/dev/null 2>&1 || echo "$(date -Is) pm2 restart failed"
  echo 0 > "$STATE"
fi
