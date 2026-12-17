#!/usr/bin/env bash
# Full local verification: reset the database, migrate, seed, build the API,
# start it, run the smoke test, stop it.
#
#   DATABASE_URL_MIGRATE=postgresql://postgres@127.0.0.1:5432/gari_go \
#   DATABASE_URL=postgresql://gari_app@127.0.0.1:5432/gari_go \
#   ./scripts/verify.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export DATABASE_URL="${DATABASE_URL:-postgresql://gari_app@127.0.0.1:55432/gari_go?schema=public}"
export DATABASE_URL_MIGRATE="${DATABASE_URL_MIGRATE:-postgresql://postgres@127.0.0.1:55432/gari_go?schema=public}"
export API_PORT="${API_PORT:-4000}"
export API_GLOBAL_PREFIX="${API_GLOBAL_PREFIX:-api/v1}"
export WEB_ORIGIN="${WEB_ORIGIN:-http://localhost:3000,http://localhost:3001,http://localhost:3002}"
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-local-dev-access-secret}"
export JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-local-dev-refresh-secret}"
export KASHIER_MODE="${KASHIER_MODE:-local-stub}"
export KASHIER_WEBHOOK_SECRET="${KASHIER_WEBHOOK_SECRET:-local-test-webhook-secret}"

echo "== 1/6 database reset and migrations"
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" npx prisma migrate reset --force --skip-generate >/tmp/migrate.log 2>&1)
tail -3 /tmp/migrate.log

echo "== 2/6 seed"
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" DATABASE_URL_MIGRATE="$DATABASE_URL_MIGRATE" npx tsx prisma/seed.ts | tail -3)

echo "== 3/6 build"
pnpm --filter @gari-go/shared build >/dev/null
pnpm --filter @gari-go/api build >/dev/null
echo "built"

echo "== 4/6 start api"
(cd services/api && node dist/main.js >/tmp/api.log 2>&1) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do
  if curl -sf "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -s "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}/health"; echo

echo "== 5/6 smoke test"
node scripts/smoke.mjs "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}"

echo "== 6/6 stop"
