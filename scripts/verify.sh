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
export WEB_ORIGIN="${WEB_ORIGIN:-http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003}"
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-local-dev-access-secret}"
export JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-local-dev-refresh-secret}"
export KASHIER_MODE="${KASHIER_MODE:-local-stub}"
# card payments are a switch. The suite runs with it on, and a second instance
# on 4001 runs with it off so both behaviours are proven in the same run.
export PAYMENTS_CARD_ENABLED="${PAYMENTS_CARD_ENABLED:-true}"
export API_OFF="http://localhost:4001/api/v1"
export KASHIER_WEBHOOK_SECRET="${KASHIER_WEBHOOK_SECRET:-local-test-webhook-secret}"
# the suite places many orders from one address in seconds; the production
# per-customer ceiling (10/minute) stays the default in the guard itself
export THROTTLE_ORDER_MAX_PER_MINUTE="${THROTTLE_ORDER_MAX_PER_MINUTE:-200}"

echo "== 1/7 database reset and migrations"
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" npx prisma migrate reset --force --skip-generate >/tmp/migrate.log 2>&1)
tail -3 /tmp/migrate.log

# the client must match the schema, or the seed talks to a column that is gone
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" npx prisma generate >/tmp/generate.log 2>&1)

echo "== 2/7 seed"
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" DATABASE_URL_MIGRATE="$DATABASE_URL_MIGRATE" npx tsx prisma/seed.ts | tail -3)

echo "== 3/7 build"
pnpm --filter @gari-go/shared build >/dev/null
pnpm --filter @gari-go/api build >/dev/null
echo "built"

echo "== 4/7 start api"
(cd services/api && node dist/main.js >/tmp/api.log 2>&1) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do
  if curl -sf "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -s "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}/health"; echo

# the same API with card payments off, so the suite can prove both sides
(cd services/api && API_PORT=4001 PAYMENTS_CARD_ENABLED=false KASHIER_MODE=disabled KASHIER_WEBHOOK_SECRET= node dist/main.js >/tmp/api-off.log 2>&1) &
API_OFF_PID=$!
trap 'kill $API_PID $API_OFF_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do
  if curl -sf "http://localhost:4001/${API_GLOBAL_PREFIX}/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -s "http://localhost:4001/${API_GLOBAL_PREFIX}/health"; echo

echo "== 5/7 smoke test"
SMOKE_FAILED=0
node scripts/smoke.mjs "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}" || SMOKE_FAILED=1

if grep -q "audit write failed" /tmp/api.log; then
  echo "!! an audit row failed to write:"
  grep -A6 "audit write failed" /tmp/api.log | head -20
  SMOKE_FAILED=1
fi

echo "== 6/7 stop"

echo "== 7/7 leave the database as it ships"
# The smoke test creates staff accounts, roles, orders and ledger lines to prove
# the rules. None of that belongs in the database the user opens, so the last
# step puts the clean seed back.
kill $API_PID 2>/dev/null || true
trap - EXIT
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" npx prisma migrate reset --force --skip-generate >/tmp/migrate2.log 2>&1)
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" DATABASE_URL_MIGRATE="$DATABASE_URL_MIGRATE" npx tsx prisma/seed.ts >/tmp/seed2.log 2>&1)
tail -2 /tmp/seed2.log
if [ "$SMOKE_FAILED" -ne 0 ]; then
  echo "smoke test failed; the database was still reset to the clean seed"
  exit 1
fi
