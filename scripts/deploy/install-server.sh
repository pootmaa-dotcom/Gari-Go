#!/usr/bin/env bash
# Prepare a fresh Ubuntu VM for Gari Go. Idempotent: running it twice is safe,
# and it never overwrites an existing /etc/gari-go/deploy.env.
#
#   sudo ./scripts/deploy/install-server.sh                 # use the hostname in deploy.env
#   sudo GARI_HOST=130-61-12-34.sslip.io ./scripts/deploy/install-server.sh
#
# What it does: Node 20, Postgres 16, Caddy, a service user, the uploads
# directory outside the web root, the API systemd unit, and the Caddy site.
set -euo pipefail

CONF_DIR="/etc/gari-go"
CONF="$CONF_DIR/deploy.env"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

log() { printf '\n== %s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

if [ "$(id -u)" -ne 0 ]; then
  echo "run this with sudo" >&2
  exit 1
fi

log "config"
mkdir -p "$CONF_DIR"
chmod 755 "$CONF_DIR"
if [ ! -f "$CONF" ]; then
  cp "$REPO_DIR/deploy/deploy.env.example" "$CONF"
  chmod 600 "$CONF"
  echo "created $CONF from the example"
else
  echo "$CONF already exists, keeping it"
fi
# shellcheck disable=SC1090
set -a; . "$CONF"; set +a

# The hostname can be given on the command line; it is then written once.
if [ -n "${GARI_HOST:-}" ] && ! grep -q "^GARI_HOST=\"${GARI_HOST}\"" "$CONF"; then
  sed -i "s|^GARI_HOST=.*|GARI_HOST=\"${GARI_HOST}\"|" "$CONF"
  set -a; . "$CONF"; set +a
fi
if [ -z "${GARI_HOST:-}" ]; then
  echo "GARI_HOST is empty: set it in $CONF or pass GARI_HOST=... to this script" >&2
  exit 1
fi

# Passwords are generated once and kept in the config file.
if [ -z "${GARI_DB_OWNER_PASSWORD:-}" ]; then
  GARI_DB_OWNER_PASSWORD="$(openssl rand -hex 24)"
  sed -i "s|^GARI_DB_OWNER_PASSWORD=.*|GARI_DB_OWNER_PASSWORD=\"${GARI_DB_OWNER_PASSWORD}\"|" "$CONF"
fi
if [ -z "${GARI_DB_APP_PASSWORD:-}" ]; then
  GARI_DB_APP_PASSWORD="$(openssl rand -hex 24)"
  sed -i "s|^GARI_DB_APP_PASSWORD=.*|GARI_DB_APP_PASSWORD=\"${GARI_DB_APP_PASSWORD}\"|" "$CONF"
fi
set -a; . "$CONF"; set +a

log "packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg lsb-release jq git rsync openssl ufw

log "node 20"
if ! have node || [[ "$(node -v)" != v20* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
if ! have pnpm; then
  corepack enable
  corepack prepare pnpm@9 --activate || npm install -g pnpm@9
fi
node -v
pnpm -v

log "postgres 16"
if ! have psql || [[ "$(psql -V)" != *" 16."* ]]; then
  install -d /usr/share/postgresql-common/pgdg
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -y
  apt-get install -y postgresql-16 postgresql-client-16
fi
systemctl enable --now postgresql
psql -V

log "database and roles"
# The owner runs migrations and the seed. gari_app is created by the first
# migration; its password is set here and again on every deploy.
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${GARI_DB_OWNER}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE ROLE ${GARI_DB_OWNER} LOGIN CREATEDB CREATEROLE PASSWORD '${GARI_DB_OWNER_PASSWORD}'"
sudo -u postgres psql -c "ALTER ROLE ${GARI_DB_OWNER} WITH LOGIN CREATEDB CREATEROLE PASSWORD '${GARI_DB_OWNER_PASSWORD}'"
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${GARI_DB_NAME}'" | grep -q 1 || \
  sudo -u postgres createdb -O "${GARI_DB_OWNER}" "${GARI_DB_NAME}"

log "service user and directories"
id -u "$GARI_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash "$GARI_USER"
mkdir -p "$GARI_APP_DIR" "$GARI_UPLOADS_DIR" /var/lib/gari-go/photos
# Documents live outside the repo and outside every web root, and only the
# service user may read them.
chown -R "$GARI_USER:$GARI_USER" "$GARI_UPLOADS_DIR" /var/lib/gari-go
chmod 750 "$GARI_UPLOADS_DIR" /var/lib/gari-go
chmod 755 "$GARI_APP_DIR"

log "api environment"
API_ENV="/etc/gari-go/api.env"
if [ ! -f "$API_ENV" ]; then
  ACCESS_SECRET="$(openssl rand -hex 32)"
  REFRESH_SECRET="$(openssl rand -hex 32)"
  cat > "$API_ENV" <<ENV
NODE_ENV=production
API_PORT=${GARI_API_PORT}
DATABASE_URL=postgresql://gari_app:${GARI_DB_APP_PASSWORD}@127.0.0.1:${GARI_DB_PORT}/${GARI_DB_NAME}?schema=public
DATABASE_URL_MIGRATE=postgresql://${GARI_DB_OWNER}:${GARI_DB_OWNER_PASSWORD}@127.0.0.1:${GARI_DB_PORT}/${GARI_DB_NAME}?schema=public
JWT_ACCESS_SECRET=${ACCESS_SECRET}
JWT_REFRESH_SECRET=${REFRESH_SECRET}
WEB_ORIGIN=${GARI_WEB_ORIGIN:-http://localhost:3000}
UPLOADS_DIR=${GARI_UPLOADS_DIR}
NODE_OPTIONS=${GARI_NODE_OPTIONS}
ENV
  chown "root:${GARI_USER}" "$API_ENV"
  chmod 640 "$API_ENV"
  echo "created $API_ENV"
else
  # keep secrets, refresh the values that come from deploy.env
  sed -i "s|^UPLOADS_DIR=.*|UPLOADS_DIR=${GARI_UPLOADS_DIR}|; s|^API_PORT=.*|API_PORT=${GARI_API_PORT}|" "$API_ENV"
  echo "kept existing $API_ENV"
fi

log "systemd unit"
install -m 644 "$REPO_DIR/deploy/gari-go-api.service" /etc/systemd/system/gari-go-api.service
systemctl daemon-reload
systemctl enable gari-go-api

log "caddy"
if ! have caddy; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
sed "s|__GARI_HOST__|${GARI_HOST}|" "$REPO_DIR/deploy/Caddyfile.template" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl enable --now caddy
systemctl reload caddy || systemctl restart caddy

log "firewall"
ufw allow OpenSSH >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

log "done"
cat <<NEXT
Machine prepared.
  host:        ${GARI_HOST}
  app dir:     ${GARI_APP_DIR}
  uploads:     ${GARI_UPLOADS_DIR}
  config:      ${CONF}  (mode 600)
  api env:     ${API_ENV} (mode 640, root:${GARI_USER})

Next: put the code in ${GARI_APP_DIR} and run scripts/deploy/deploy-app.sh
NEXT
