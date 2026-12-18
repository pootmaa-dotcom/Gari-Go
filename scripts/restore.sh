#!/usr/bin/env bash
# Restore a backup into a database and an uploads directory.
#
#   TARGET_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gari_go_restored \
#   ./scripts/restore.sh backups/backup-20261218-010203
#
# Checks the archive against its manifest before touching anything, then restores
# and compares row counts and the merchant payable total with what was recorded.
# Any mismatch fails loudly: a restore that silently drops rows is worse than no
# restore at all.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="${1:?usage: restore.sh <backup directory>}"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL to the database to restore into}"

# Prisma-style URLs carry ?schema=public, which pg_restore and psql reject.
PG_URL="${TARGET_DATABASE_URL%%\?*}"

for file in database.dump uploads.tar.gz manifest.json; do
  [ -f "$DIR/$file" ] || { echo "missing $DIR/$file" >&2; exit 1; }
done

echo "== verify the archive against its manifest"
node - "$DIR" <<'NODE'
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const [dir] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8"));
let bad = 0;
for (const key of ["database", "uploads"]) {
  const part = manifest[key];
  const actual = createHash("sha256").update(readFileSync(`${dir}/${part.file}`)).digest("hex");
  if (actual !== part.sha256) {
    console.error(`  ${part.file} does not match the manifest (${actual.slice(0, 12)} != ${part.sha256.slice(0, 12)})`);
    bad++;
  } else {
    console.log(`  ${part.file} ok`);
  }
}
if (bad > 0) process.exit(1);
NODE

echo "== database"
pg_restore --clean --if-exists --no-owner --no-privileges --dbname "$PG_URL" "$DIR/database.dump"
echo "   restored"

echo "== uploads"
UPLOADS="$ROOT/services/api/public"
mkdir -p "$UPLOADS"
rm -rf "$UPLOADS/uploads"
tar -xzf "$DIR/uploads.tar.gz" -C "$UPLOADS"
echo "   extracted"

echo "== compare with the manifest"
node - "$DIR" "$PG_URL" <<'NODE'
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const [dir, url] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8"));
const psql = (sql) => execFileSync("psql", [url, "-tAc", sql], { encoding: "utf8" }).trim();

let bad = 0;
for (const [table, expected] of Object.entries(manifest.counts)) {
  if (expected === null) continue;
  const actual = Number(psql(`SELECT count(*) FROM ${table}`));
  const ok = actual === expected;
  if (!ok) bad++;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${table}: ${actual} (expected ${expected})`);
}
const balance = psql(
  `SELECT coalesce(sum(CASE WHEN direction='CREDIT' THEN "amountMinor" ELSE -"amountMinor" END), 0)
     FROM ledger_lines ll JOIN ledger_accounts la ON la.id = ll."accountId"
    WHERE la.type = 'MERCHANT_PAYABLE'`,
);
const balanceOk = balance === manifest.merchantPayableMinor;
if (!balanceOk) bad++;
console.log(`  ${balanceOk ? "ok  " : "FAIL"} merchant payable: ${balance} (expected ${manifest.merchantPayableMinor})`);
if (bad > 0) {
  console.error(`restore does not match the backup in ${bad} place(s)`);
  process.exit(1);
}
NODE

echo
echo "restore verified: $DIR -> $TARGET_DATABASE_URL"
