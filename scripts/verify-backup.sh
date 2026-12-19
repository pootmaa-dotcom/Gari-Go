#!/usr/bin/env bash
# Prove the backup and restore path works, on the real database, in two passes:
#
#   1. A restored copy of the current database runs the whole smoke suite, so the
#      restored rows are not just present but usable.
#   2. After real money movement (a delivered order and a refund), a backup is
#      restored and the merchant payable total must come back identical. Money is
#      the thing that must survive, so it gets its own assertion.
#
# A deliberately damaged archive is then refused rather than restored.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PG_BASE="${PG_BASE:-postgresql://postgres@127.0.0.1:55432}"
export DATABASE_URL_MIGRATE="${DATABASE_URL_MIGRATE:-$PG_BASE/gari_go?schema=public}"
export API_PORT="${RESTORED_API_PORT:-4010}"
export API_GLOBAL_PREFIX="${API_GLOBAL_PREFIX:-api/v1}"
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-local-dev-access-secret}"
export JWT_REFRESH_SECRET="${JWT_REFRESH_SECRET:-local-dev-refresh-secret}"
export WEB_ORIGIN="${WEB_ORIGIN:-http://localhost:3000}"
export KASHIER_MODE="${KASHIER_MODE:-local-stub}"
export KASHIER_WEBHOOK_SECRET="${KASHIER_WEBHOOK_SECRET:-local-test-webhook-secret}"
# the suite proves both payment configurations in one run, and places many
# orders from one address in seconds; both need saying here as well
export PAYMENTS_CARD_ENABLED="${PAYMENTS_CARD_ENABLED:-true}"
export THROTTLE_ORDER_MAX_PER_MINUTE="${THROTTLE_ORDER_MAX_PER_MINUTE:-200}"
export API_OFF="${API_OFF:-http://localhost:4011/api/v1}"

DB_ONE="gari_go_restored"
DB_TWO="gari_go_restored_money"
PAYABLE_SQL="SELECT coalesce(sum(CASE WHEN direction='CREDIT' THEN \"amountMinor\" ELSE -\"amountMinor\" END),0)
  FROM ledger_lines ll JOIN ledger_accounts la ON la.id = ll.\"accountId\" WHERE la.type='MERCHANT_PAYABLE'"

reset_db() {
  psql "$PG_BASE/postgres" -tAc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$1'" >/dev/null
  psql "$PG_BASE/postgres" -c "DROP DATABASE IF EXISTS $1" >/dev/null
  psql "$PG_BASE/postgres" -c "CREATE DATABASE $1" >/dev/null
}

start_api() {
  # A stale API on the same port would keep its own throttle counters, and the
  # suite would hit 429s that have nothing to do with the code.
  if command -v fuser >/dev/null 2>&1; then fuser -k "${API_PORT}/tcp" >/dev/null 2>&1 || true; sleep 1; fi
  (cd services/api && DATABASE_URL="$1" node dist/main.js >/tmp/api-backup-check.log 2>&1) &
  API_PID=$!
  for _ in $(seq 1 60); do
    curl -sf "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}/health" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "the API did not start against $1" >&2
  exit 1
}

# the same build with card payments off, so the suite can prove both sides here too
start_api_off() {
  if command -v fuser >/dev/null 2>&1; then fuser -k 4011/tcp >/dev/null 2>&1 || true; sleep 1; fi
  (cd services/api && DATABASE_URL="$1" API_PORT=4011 PAYMENTS_CARD_ENABLED=false KASHIER_MODE=disabled KASHIER_WEBHOOK_SECRET= node dist/main.js >/tmp/api-off-backup.log 2>&1) &
  API_OFF_PID=$!
  for _ in $(seq 1 60); do
    curl -sf "http://localhost:4011/${API_GLOBAL_PREFIX}/health" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "the second API did not start" >&2
  exit 1
}

stop_api() { kill "$API_PID" ${API_OFF_PID:-} 2>/dev/null || true; sleep 1; }
trap 'stop_api 2>/dev/null || true' EXIT

pnpm --filter @gari-go/shared build >/dev/null 2>&1
pnpm --filter @gari-go/api build >/dev/null 2>&1

echo "== 1/7 put the working database into the known seeded state"
# The suite asserts absolute numbers, so it needs a known starting point. This
# also makes the whole script repeatable on any machine.
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" npx prisma migrate reset --force --skip-generate >/tmp/reset.log 2>&1)
(cd packages/db && DATABASE_URL="$DATABASE_URL_MIGRATE" DATABASE_URL_MIGRATE="$DATABASE_URL_MIGRATE" npx tsx prisma/seed.ts >/tmp/seed.log 2>&1)
tail -1 /tmp/seed.log

echo "== 2/7 back up the current database, with an uploaded document in it"
# An upload first, so the restore has a real file to prove. The hash is what the
# restored copy has to serve back.
start_api "$DATABASE_URL_MIGRATE"
UPLOAD_SHA="$(node scripts/upload-fixture.mjs upload "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}")"
stop_api
echo "   uploaded a document, sha256 $UPLOAD_SHA"
rm -rf /tmp/backup-test
./scripts/backup.sh /tmp/backup-test | tail -3
BACKUP_DIR="$(ls -d /tmp/backup-test/backup-* | tail -1)"

echo "== 3/7 restore it into a separate database and run the whole suite there"
reset_db "$DB_ONE"
TARGET_DATABASE_URL="$PG_BASE/$DB_ONE?schema=public" ./scripts/restore.sh "$BACKUP_DIR" | tail -3
start_api "$PG_BASE/$DB_ONE?schema=public"
start_api_off "$PG_BASE/$DB_ONE?schema=public"
# the point of putting uploads in the backup: the restored copy still serves it
RESTORED_SHA="$(node scripts/upload-fixture.mjs check "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}" "$UPLOAD_SHA")"
echo "   the restored copy serves the uploaded document, sha256 $RESTORED_SHA, identical"
node scripts/smoke.mjs "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}" > /tmp/smoke-restored.log 2>&1 || {
  tail -12 /tmp/smoke-restored.log
  echo "the suite failed against the restored data"
  exit 1
}
grep -E "passed," /tmp/smoke-restored.log | tail -1
stop_api

echo "== 4/7 create real money movement, then back it up"
start_api "$DATABASE_URL_MIGRATE"
node scripts/finance-fixture.mjs "http://localhost:${API_PORT}/${API_GLOBAL_PREFIX}"
stop_api
rm -rf /tmp/backup-money
./scripts/backup.sh /tmp/backup-money | tail -2
MONEY_DIR="$(ls -d /tmp/backup-money/backup-* | tail -1)"
EXPECTED="$(node -e "console.log(require('$MONEY_DIR/manifest.json').merchantPayableMinor)")"
echo "   merchant payable before backup: $EXPECTED piastres"
if [ "$EXPECTED" = "0" ]; then
  echo "FAIL: no money moved, so the restore proves nothing"
  exit 1
fi

echo "== 5/7 restore the money backup and compare the balances"
reset_db "$DB_TWO"
TARGET_DATABASE_URL="$PG_BASE/$DB_TWO?schema=public" ./scripts/restore.sh "$MONEY_DIR" | tail -3
ACTUAL="$(psql "$PG_BASE/$DB_TWO" -tAc "$PAYABLE_SQL" | tr -d ' ')"
if [ "$ACTUAL" != "$EXPECTED" ]; then
  echo "FAIL: merchant payable after restore is $ACTUAL, expected $EXPECTED"
  exit 1
fi
echo "   merchant payable after restore: $ACTUAL piastres, identical"

echo "== 6/7 a damaged archive must be refused, not restored"
cp -r "$BACKUP_DIR" /tmp/backup-damaged
printf 'x' >> /tmp/backup-damaged/database.dump
if TARGET_DATABASE_URL="$PG_BASE/$DB_TWO?schema=public" ./scripts/restore.sh /tmp/backup-damaged > /tmp/restore-damaged.log 2>&1; then
  echo "FAIL: a damaged backup was restored"
  exit 1
fi
grep -E "does not match the manifest" /tmp/restore-damaged.log | head -1
echo "   refused, as it should be"

echo "== 7/7 clean up"
reset_db "$DB_ONE" || true
reset_db "$DB_TWO" || true
rm -rf /tmp/backup-test /tmp/backup-money /tmp/backup-damaged
echo
echo "backup and restore verified: suite green on a restored copy, money identical after restore"
