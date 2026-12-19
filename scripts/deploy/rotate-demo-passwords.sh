#!/usr/bin/env bash
# Give every seeded demo account its own password.
#
# The single shared demo password is fine on a laptop. On a public URL it is one
# string that opens a seller, a customer and the admin console: a seller who
# reads it can sign in as the platform owner. This gives each seeded account a
# different password, all of them not the one in the README.
#
#   ./scripts/deploy/rotate-demo-passwords.sh            # create once, keep after
#   ./scripts/deploy/rotate-demo-passwords.sh --rotate   # force new ones
#
# Writes $GARI_CONF_DIR/demo-credentials.txt (default /etc/gari-go) with one
# line per role, mode 600, and prints only the roles it changed. It never prints
# a password: read the file, or hand the file to whoever needs it.
set -euo pipefail

CONF_DIR="${GARI_CONF_DIR:-/etc/gari-go}"
CONF="$CONF_DIR/deploy.env"
API_ENV="$CONF_DIR/api.env"
CRED="$CONF_DIR/demo-credentials.txt"

# phone:role-label. The labels are what the credentials file keys are built from.
ACCOUNTS=(
  "+201000000001:seller_1"
  "+201000000002:seller_2"
  "+201200000001:customer"
  "+201200000009:admin"
)

FORCE=0
case "${1:-}" in
  --rotate) FORCE=1 ;;
  "") ;;
  *) echo "usage: $0 [--rotate]" >&2; exit 2 ;;
esac

[ -f "$API_ENV" ] || { echo "missing $API_ENV" >&2; exit 1; }
# shellcheck disable=SC1090
set -a; . "$API_ENV"; set +a
[ -n "${DATABASE_URL_MIGRATE:-}" ] || { echo "DATABASE_URL_MIGRATE is not set in $API_ENV" >&2; exit 1; }

if [ -f "$CRED" ] && [ "$FORCE" -eq 0 ]; then
  echo "$CRED already holds per-role passwords; nothing changed (use --rotate to force)" >&2
  exit 0
fi

hash_of() {
  node -e '
const { randomBytes, scryptSync } = require("node:crypto");
const salt = randomBytes(16).toString("hex");
process.stdout.write(`scrypt$${salt}$${scryptSync(process.argv[1], salt, 64).toString("hex")}`);
' "$1"
}

gen_password() {
  openssl rand -base64 32 | tr -dc 'A-Za-z2-9' | cut -c1-16
}

SQL="$(mktemp)"
OUT="$(mktemp)"
trap 'rm -f "$SQL" "$OUT"' EXIT

umask 077
: >"$CRED.tmp"
{
  echo "# Gari Go demo accounts on this host. One password per role, none of them"
  echo "# the README password. Seeded phones: +201000000001 +201000000002 +201200000001 +201200000009"
} >>"$CRED.tmp"

for entry in "${ACCOUNTS[@]}"; do
  phone="${entry%%:*}"
  role="${entry##*:}"
  password="$(gen_password)"
  hash="$(hash_of "$password")"

  cat >>"$SQL" <<SQLTEXT
UPDATE users
   SET "passwordHash" = '$hash',
       "tokenVersion" = "tokenVersion" + 1,
       "failedLoginCount" = 0,
       "lockedUntil" = NULL
 WHERE phone = '$phone';
SQLTEXT
  printf 'password_%s=%s\n' "$role" "$password" >>"$CRED.tmp"
done

echo "set_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)" >>"$CRED.tmp"

# One transaction: either every account moves to its new password or none does.
{
  echo "BEGIN;"
  cat "$SQL"
  echo "COMMIT;"
} | psql "$DATABASE_URL_MIGRATE" -tA -v ON_ERROR_STOP=1 >"$OUT"

changed="$(tr '\n' ' ' <"$OUT")"
if [ -z "${changed// /}" ]; then
  echo "no demo account matched; is the database seeded?" >&2
  rm -f "$CRED.tmp"
  exit 1
fi

mv "$CRED.tmp" "$CRED"
chmod 600 "$CRED"
chown root:"${GARI_USER:-garigo}" "$CRED" 2>/dev/null || true

echo "per-role passwords written for: ${changed}"
echo "stored in $CRED (mode 600). Passwords are not printed here."
