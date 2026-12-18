#!/usr/bin/env bash
# Build, migrate and restart the API on the VM. Idempotent: it can be run
# again after a failure at any point, and it always ends by asking the API
# whether it is healthy.
#
#   sudo ./scripts/deploy/deploy-app.sh              # install deps, build, migrate, seed, restart
#   sudo ./scripts/deploy/deploy-app.sh --no-seed    # leave the data alone
#   sudo ./scripts/deploy/deploy-app.sh --keep-demo-password   # do not touch the demo password
#
# The seeded demo accounts get a generated password on the first run (stored in
# /etc/gari-go/demo-credentials.txt and printed once at the end). Use
# rotate-demo-password.sh --rotate to force a new one.
#
# Run it from the code directory on the server (/srv/gari-go by default).
set -euo pipefail

CONF="/etc/gari-go/deploy.env"
API_ENV="/etc/gari-go/api.env"
SEED=1
ROTATE=1
for arg in "$@"; do
  case "$arg" in
    --no-seed) SEED=0 ;;
    --keep-demo-password) ROTATE=0 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\n== %s\n' "$*"; }
[ -f "$CONF" ] || { echo "missing $CONF: run install-server.sh first" >&2; exit 1; }
[ -f "$API_ENV" ] || { echo "missing $API_ENV: run install-server.sh first" >&2; exit 1; }
# shellcheck disable=SC1090
set -a; . "$CONF"; set +a
set -a; . "$API_ENV"; set +a

APP_DIR="${GARI_APP_DIR:-/srv/gari-go}"
RUN_AS="${GARI_USER:-garigo}"
cd "$APP_DIR"

if [ "$(id -u)" -eq 0 ]; then
  as_user() { sudo -u "$RUN_AS" --preserve-env=PATH bash -lc "$*"; }
else
  as_user() { bash -lc "$*"; }
fi

log "postgres reachable"
until pg_isready -h 127.0.0.1 -p "${GARI_DB_PORT:-5432}" >/dev/null 2>&1; do
  echo "waiting for postgres"; sleep 2
done

log "app role password matches the environment"
# The role is created by the first migration; this keeps its password in step
# with DATABASE_URL on every deploy, so a rotated password cannot lock the API out.
sudo -u postgres psql -c "DO \$\$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='gari_app') THEN
    EXECUTE format('ALTER ROLE gari_app WITH LOGIN PASSWORD %L', '${GARI_DB_APP_PASSWORD}');
  END IF;
END \$\$;" >/dev/null

log "dependencies"
as_user "corepack pnpm install --frozen-lockfile --prod=false" || as_user "corepack pnpm install"

log "build"
as_user "corepack pnpm build"

log "prisma client"
as_user "corepack pnpm db:generate"

log "migrations"
# Migrations and the seed run as the owner: the API's own role is deliberately
# not allowed to change the schema.
DATABASE_URL="$DATABASE_URL_MIGRATE" as_user "DATABASE_URL='$DATABASE_URL_MIGRATE' corepack pnpm db:migrate"

if [ "$SEED" -eq 1 ]; then
  log "seed (idempotent upserts)"
  as_user "DATABASE_URL='$DATABASE_URL_MIGRATE' corepack pnpm db:seed"
fi

log "demo accounts"
# The seeded password is in the README, which is fine on a laptop and not fine
# on a URL the internet can reach. Generated once, kept on later runs so it does
# not change under him, and printed at the end of a successful deploy only.
DEMO_PASSWORD=""
CRED="/etc/gari-go/demo-credentials.txt"
if [ "$ROTATE" -eq 1 ]; then
  "$(dirname "${BASH_SOURCE[0]}")/rotate-demo-password.sh" ${ROTATE_FORCE:+--rotate} || {
    echo "could not rotate the demo password" >&2
    exit 1
  }
  DEMO_PASSWORD="$(sed -n 's/^password=//p' "$CRED" | head -1)"
else
  echo "keeping the documented demo password (--keep-demo-password)"
fi

log "uploads directory"
install -d -o "$RUN_AS" -g "$RUN_AS" -m 750 "$UPLOADS_DIR"

log "restart api"
systemctl restart gari-go-api
systemctl --no-pager --lines=0 status gari-go-api || true

log "local health"
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${API_PORT:-4000}/api/v1/health" >/tmp/gari-health.json 2>/dev/null; then
    cat /tmp/gari-health.json; echo
    break
  fi
  sleep 2
  if [ "$i" -eq 30 ]; then
    echo "the API did not answer on 127.0.0.1:${API_PORT:-4000} within 60s" >&2
    journalctl -u gari-go-api --no-pager --lines=40 >&2
    exit 1
  fi
done

log "done"
if [ -n "$DEMO_PASSWORD" ]; then
  cat <<CREDS

Demo accounts on this host use a password that is NOT the one in the README.
Pass this to the owner privately; it is also in ${CRED} (mode 640, root-only).

    password: ${DEMO_PASSWORD}

    sellers  +201000000001  +201000000002
    customer +201200000001
    admin    +201200000009
CREDS
fi
echo
echo "Now check it from outside: ./scripts/deploy/verify-deployment.sh https://${GARI_HOST}"
echo "(it reads the demo password from ${CRED})"
