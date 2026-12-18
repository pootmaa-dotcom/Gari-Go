#!/usr/bin/env bash
# Back up everything that would be missed: the database and the uploaded files,
# in one timestamped directory with a manifest that says what is inside and what
# it should hash to.
#
#   DATABASE_URL_MIGRATE=postgresql://postgres@127.0.0.1:5432/gari_go \
#   ./scripts/backup.sh [output-dir]
#
# Output: <dir>/backup-YYYYMMDD-HHMMSS/{database.dump,uploads.tar.gz,manifest.json}
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_ROOT="${1:-$ROOT/backups}"
: "${DATABASE_URL_MIGRATE:?set DATABASE_URL_MIGRATE to the database owner connection string}"

# Prisma URLs carry ?schema=public, which pg_dump and psql reject. Everything in
# this script talks to the default schema, so the query string is dropped here.
PG_URL="${DATABASE_URL_MIGRATE%%\?*}"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DIR="$OUT_ROOT/backup-$STAMP"
mkdir -p "$DIR"

# Outside every web root: seller documents are not served by URL at all.
UPLOADS="$ROOT/var/uploads"

echo "== database"
pg_dump --format=custom --no-owner --no-privileges --file "$DIR/database.dump" "$PG_URL"
echo "   $(du -h "$DIR/database.dump" | cut -f1) database.dump"

echo "== uploads"
if [ -d "$UPLOADS" ]; then
  tar -czf "$DIR/uploads.tar.gz" -C "$ROOT/var" uploads
  echo "   $(du -h "$DIR/uploads.tar.gz" | cut -f1) uploads.tar.gz"
else
  # An empty archive is still a record that there was nothing to save, which is
  # different from forgetting to back it up.
  tar -czf "$DIR/uploads.tar.gz" --files-from /dev/null
  echo "   no uploads directory; empty archive recorded"
fi

echo "== manifest"
node - "$DIR" "$PG_URL" <<'NODE'
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync, statSync } = require("node:fs");
const [dir, url] = process.argv.slice(2);

const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const psql = (sql) =>
  execFileSync("psql", [url, "-tAc", sql], { encoding: "utf8" }).trim();

const counts = {};
for (const table of [
  "users", "merchants", "products", "orders", "order_items",
  "ledger_lines", "journal_entries", "settlements", "refunds",
  "staff_accounts", "admin_audit_logs", "fee_rules",
]) {
  try {
    counts[table] = Number(psql(`SELECT count(*) FROM ${table}`));
  } catch {
    counts[table] = null;
  }
}
const balance = psql(
  `SELECT coalesce(sum(CASE WHEN direction='CREDIT' THEN "amountMinor" ELSE -"amountMinor" END), 0)
     FROM ledger_lines ll JOIN ledger_accounts la ON la.id = ll."accountId"
    WHERE la.type = 'MERCHANT_PAYABLE'`,
);

const manifest = {
  createdAt: new Date().toISOString(),
  database: { file: "database.dump", sha256: sha(`${dir}/database.dump`), bytes: statSync(`${dir}/database.dump`).size },
  uploads: { file: "uploads.tar.gz", sha256: sha(`${dir}/uploads.tar.gz`), bytes: statSync(`${dir}/uploads.tar.gz`).size },
  counts,
  // The number money has to survive on: total owed to merchants.
  merchantPayableMinor: balance,
};
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`   ${JSON.stringify(counts)}`);
console.log(`   merchant payable ${balance} piastres`);
NODE

echo
echo "backup ready: $DIR"
