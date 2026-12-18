#!/usr/bin/env bash
# Give the seeded demo accounts a password that is not the one in the README.
#
# The documented password is fine on a laptop. On a public URL it is a door: the
# host answers to the whole internet, and those four accounts can see real data.
#
#   ./scripts/deploy/rotate-demo-password.sh            # create once, keep after
#   ./scripts/deploy/rotate-demo-password.sh --rotate   # force a new one
#
# The password lands in /etc/gari-go/demo-credentials.txt (mode 640,
# root:garigo) and is printed by deploy-app.sh at the end of a successful
# deploy. It is never written into the repo or into a log.
set -euo pipefail

CONF_DIR="${GARI_CONF_DIR:-/etc/gari-go}"
CONF="$CONF_DIR/deploy.env"
API_ENV="$CONF_DIR/api.env"
CRED="$CONF_DIR/demo-credentials.txt"

# The accounts the seed creates: two sellers, one customer, one admin.
DEMO_PHONES=("+201000000001" "+201000000002" "+201200000001" "+201200000009")

FORCE=0
case "${1:-}" in
  --rotate) FORCE=1 ;;
  "") ;;
  *) echo "usage: $0 [--rotate]" >&2; exit 2 ;;
esac

[ -f "$API_ENV" ] || { echo "missing $API_ENV: run install-server.sh first" >&2; exit 1; }
# shellcheck disable=SC1090
set -a; . "$API_ENV"; set +a
[ -n "${DATABASE_URL_MIGRATE:-}" ] || { echo "DATABASE_URL_MIGRATE is not set in $API_ENV" >&2; exit 1; }

if [ -f "$CRED" ] && [ "$FORCE" -eq 0 ]; then
  PASSWORD="$(sed -n 's/^password=//p' "$CRED" | head -1)"
  ACTION="kept"
  if [ -z "$PASSWORD" ]; then
    echo "$CRED exists but holds no password; re-run with --rotate" >&2
    exit 1
  fi
else
  # 16 characters, no shell or URL metacharacters, easy to read out loud.
  PASSWORD="$(openssl rand -base64 32 | tr -dc 'A-Za-z2-9' | cut -c1-16)"
  ACTION="new"
fi

# Same format the application verifies: scrypt$<salt hex>$<key hex>
HASH="$(node -e '
const { randomBytes, scryptSync } = require("node:crypto");
const password = process.argv[1];
const salt = randomBytes(16).toString("hex");
process.stdout.write(`scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`);
' "$PASSWORD")"

IN_LIST="$(printf "'%s'," "${DEMO_PHONES[@]}")"
IN_LIST="${IN_LIST%,}"

# psql only substitutes :'hash' on stdin, not with -c, and stdin also keeps the
# hash out of the process list.
UPDATED="$(psql "$DATABASE_URL_MIGRATE" -tA -v ON_ERROR_STOP=1 -v hash="$HASH" <<SQL | tr '\n' ' '
UPDATE users
   SET "passwordHash" = :'hash',
       "tokenVersion" = "tokenVersion" + 1,
       "failedLoginCount" = 0,
       "lockedUntil" = NULL
 WHERE phone IN (${IN_LIST})
 RETURNING phone;
SQL
)"

if [ -z "${UPDATED// /}" ]; then
  echo "no demo account matched; is the database seeded?" >&2
  exit 1
fi

umask 077
{
  echo "# Gari Go demo accounts on this host. Not the README password."
  echo "# Seeded phones: ${DEMO_PHONES[*]}"
  echo "password=${PASSWORD}"
  echo "set_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$CRED"
chown root:"${GARI_USER:-garigo}" "$CRED" 2>/dev/null || chown root:root "$CRED" 2>/dev/null || true
chmod 640 "$CRED"

echo "demo password ${ACTION}: updated ${UPDATED}"
echo "stored in $CRED (mode 640, root:${GARI_USER:-garigo})"
