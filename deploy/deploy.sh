#!/usr/bin/env bash
# Update the quiz on the VPS: pull → install → migrate → build → publish → restart → health check.
#   ~/landoclock-quiz/deploy.sh            (symlink to this file)
# First-time setup is described in DEPLOY_VPS_PLAN.md.
set -euo pipefail

BASE="${QUIZ_BASE:-$HOME/landoclock-quiz}"
APP="$BASE/app"
WEB_ROOT="${QUIZ_WEB_ROOT:-/var/www/test.landoclock.com}"
ENV_FILE="$APP/apps/api/.env"

log() { printf '\n\033[1;35m▸ %s\033[0m\n' "$*"; }

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. See DEPLOY_VPS_PLAN.md step 6." >&2; exit 1; }
# Read settings the scripts need (Prisma reads DATABASE_URL/DIRECT_URL from the environment).
set -a; . "$ENV_FILE"; set +a
API_PORT="${API_PORT:-4100}"

cd "$APP"
if [ -z "${QUIZ_DEPLOY_PULLED:-}" ]; then
  log "Pull latest main"
  git fetch --quiet origin main
  git reset --hard origin/main   # the server copy is never edited by hand
  git log -1 --format='  %h %s (%cr)'
  # This script may have just changed: restart it from the fresh copy.
  export QUIZ_DEPLOY_PULLED=1
  exec "$APP/deploy/deploy.sh" "$@"
fi

log "Back up the database before changing anything"
"$APP/deploy/backup.sh" predeploy

log "Install dependencies"
# --include=dev: the build needs TypeScript, Vite, tsx and the Prisma CLI even though
# NODE_ENV=production is loaded from .env. Install scripts are limited to the
# packages listed under "allowScripts" in package.json (npm ≥ 11.19 blocks the rest).
# NODE_ENV=production makes npm omit dev packages and --include=dev doesn't override it for `npm ci`.
NODE_ENV=development npm ci --include=dev --no-audit --no-fund

log "Build shared package"
npm run build -w @loc/shared

log "Database: generate client + apply migrations"
npm run db:generate -w @loc/api
npm run db:deploy -w @loc/api

log "Build web app"
npm run build -w @loc/web

log "Publish web app → $WEB_ROOT"
mkdir -p "$WEB_ROOT"
# Copy assets first, then index.html, so visitors never get an index.html pointing at missing files.
rsync -a "$APP/apps/web/dist/assets/" "$WEB_ROOT/assets/"
rsync -a --exclude index.html --exclude assets "$APP/apps/web/dist/" "$WEB_ROOT/"
cp "$APP/apps/web/dist/index.html" "$WEB_ROOT/index.html.new" && mv "$WEB_ROOT/index.html.new" "$WEB_ROOT/index.html"
# Old hashed assets older than 7 days are no longer referenced.
find "$WEB_ROOT/assets" -type f -mtime +7 -delete || true
# Nginx runs as www-data: public files must be world-readable (the clone itself stays private).
chmod -R u=rwX,go=rX "$WEB_ROOT"

log "Restart API"
if pm2 describe landoclock-quiz-api >/dev/null 2>&1; then
  pm2 reload landoclock-quiz-api --update-env
else
  pm2 start "$APP/deploy/ecosystem.config.cjs"
fi
pm2 save >/dev/null

log "Health check"
for i in $(seq 1 15); do
  if out=$(curl -fsS "http://127.0.0.1:$API_PORT/api/health?db=1" 2>/dev/null); then
    echo "  $out"
    echo "$out" | grep -q '"db":"up"' && { log "Deployed ✔"; exit 0; }
  fi
  sleep 1
done
echo "Health check failed. Check: pm2 logs landoclock-quiz-api --lines 50" >&2
exit 1
