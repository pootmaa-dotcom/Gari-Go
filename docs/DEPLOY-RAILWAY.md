# Deploying Gari Go on Railway

The API also runs on Railway's free plans. This is the runbook for that host.
It is a different shape from the Oracle VM kit in
[DEPLOY-ORACLE-VM.md](./DEPLOY-ORACLE-VM.md): there is no VM, no systemd and no
Caddy, because Railway builds the container, terminates TLS and restarts it.

## What the repo describes

| File | What it is for |
| --- | --- |
| `Dockerfile` | how the API image is built: pnpm install, `prisma generate`, then the build of `@gari-go/shared` and `@gari-go/api` |
| `railway.toml` | tells Railway to use that Dockerfile, names the start command and the health check path |
| `scripts/deploy/verify-railway.sh` | proves a deployment from outside: 14 checks, one PASS/FAIL line each |
| `scripts/deploy/rotate-demo-passwords.sh` | gives every seeded demo account its own password |

`railway.toml` is what the Railway service builds from. If you change the build
or the start command, change it there, in the repo, and push. Do not set a
different command in the Railway dashboard: the dashboard and the file will then
disagree, and the file is the one that should win.

Migrations and the seed are deliberately **not** in the start command. A
redeploy must not reset the rotated demo passwords.

## Services

| Piece | What it is |
| --- | --- |
| `api` | web service, built from this repo, `node services/api/dist/main.js`, health check `/api/v1/health` |
| `Postgres` | Railway Postgres, the API connects as the `gari_app` role so row level security applies |
| volume on `api` | mounted at `/data`; `UPLOADS_DIR=/data/uploads`, so seller documents survive a restart |
| volume on `Postgres` | the database's own data directory |

The API must not connect as the database owner. The owner bypasses row level
security; `gari_app` does not. `scripts/deploy/rotate-demo-passwords.sh` assumes
the same owner URL the seed uses.

## Environment variables on the `api` service

```
DATABASE_URL=postgresql://gari_app:<password>@postgres.railway.internal:5432/railway
NODE_ENV=production
NODE_VERSION=22
PORT=8080
API_PORT=8080
API_GLOBAL_PREFIX=api/v1
WEB_ORIGIN=https://<service host>
UPLOADS_DIR=/data/uploads
JWT_ACCESS_SECRET=<openssl rand -hex 32>
JWT_REFRESH_SECRET=<openssl rand -hex 32>
JWT_ACCESS_TTL=900
JWT_REFRESH_TTL=2592000
PAYMENTS_CARD_ENABLED=false
KASHIER_MODE=disabled
NODE_OPTIONS=--max-old-space-size=400
```

`PORT` is what Railway routes to; `API_PORT` is what the API reads. They must
match.

## First deploy, and the database

1. Create the project, the `api` service and a Postgres service, and give the
   `api` service a volume at `/data`.
2. Set the variables above. Generate both JWT secrets; never reuse the examples
   in `.env.example`.
3. Deploy: `railway up` from the repository root, or push once the service is
   connected to GitHub.
4. Run the migrations and the seed **once**, as the owner, from a machine that
   can reach the database (Railway's TCP proxy works):

   ```bash
   DATABASE_URL='postgresql://postgres:<pw>@<proxy host>:<port>/railway?sslmode=disable' pnpm db:migrate
   DATABASE_URL_MIGRATE='...same...' pnpm db:seed
   ```

5. Give the API its own database role password:

   ```sql
   ALTER ROLE gari_app WITH LOGIN PASSWORD '<new>';
   ```

   then point `DATABASE_URL` at `gari_app` and redeploy.
6. Rotate the demo passwords and check the host:

   ```bash
   GARI_CONF_DIR=/path/to/conf ./scripts/deploy/rotate-demo-passwords.sh
   GARI_CONF_DIR=/path/to/conf ./scripts/deploy/verify-railway.sh https://<service host>
   ```

   `GARI_CONF_DIR` must hold an `api.env` with `DATABASE_URL_MIGRATE` in it. The
   scripts write `demo-credentials.txt` there, one line per role.

## The seller dashboard (merchant-web)

The console is hosted as a static site on Railway's edge: free, no container, no
sleeping, no compute credit. Two things make that work.

**Static export.** `apps/merchant-web/next.config.mjs` switches to
`output: "export"` when `NEXT_OUTPUT=export`, which is how the hosted build is
made. Without that variable the app builds and runs as a normal Next server for
local work, so nothing about `pnpm dev` or `next start` changes.

```bash
cd apps/merchant-web
NEXT_OUTPUT=export NEXT_PUBLIC_API_URL=https://<api host>/api/v1 pnpm build
cd out && railway up --website --service merchant-web
```

`NEXT_PUBLIC_API_URL` is baked into the bundle at build time. That is the single
place the API address is set for the dashboard, and moving it to a custom domain
later is that variable plus a rebuild, nothing else.

**Bearer tokens instead of cookies.** The API's session cookies are
`SameSite=Lax`, which a browser never sends on a cross-site request, and
`up.railway.app` is on the Public Suffix List, so the dashboard and the API are
different sites even on the same platform. Cookie sign-in cannot work here, so
the console signs in the way the mobile app does: the API returns
`accessToken` and `refreshToken`, and every request carries
`Authorization: Bearer`.

Where the tokens live, and what it costs:

| Token | Where | Why |
| --- | --- | --- |
| access token (15 min) | memory only | never written to disk |
| refresh token (30 days) | memory, plus `sessionStorage` | a reload can re-establish the session without the password; it dies with the tab |

`sessionStorage` is readable by any script that runs on the page, which is
exactly what the httpOnly cookie design prevented. That is the price of hosting
the console on a different site than the API; a custom domain pair
(`app.example.com` + `api.example.com`) would let the cookie design come back.

The dashboard's own origin must be in `WEB_ORIGIN` on the API service, comma
separated, or the browser will refuse the requests.

## What does not apply from the Oracle kit

- `install-server.sh`: nothing to install. No apt packages, no Caddy, no ufw, no
  service user, no `/etc/gari-go`.
- `deploy-app.sh`: Railway builds and restarts the container. Its health loop
  and `systemctl restart` have no equivalent here.
- `deploy/gari-go-api.service` and `deploy/Caddyfile.template`: unused. Railway's
  edge terminates TLS and forwards to the container, so there is no proxy-level
  404 for `/uploads/*`; the static-path check in `verify-railway.sh` tests the
  API's own routing instead.
- `deploy/deploy.env.example`: its settings are service variables on Railway.
- `docs/DEPLOY-ORACLE-VM.md` and its Arabic twin: VM-specific (sslip.io, security
  lists, capacity).

## Limits of this host, as deployed

- The free tier starts as a 30-day trial: $5 of one-time credit, no card, and
  services do not sleep. When it ends, services stop until the workspace is moved
  to a plan, and a redeploy is needed.
- Volumes are 0.5 GB each on the free and trial plans. The free plan allows one
  volume per project; this project uses two (database and uploads), so the move
  off the trial needs a decision about the uploads volume before it is forced.
- Uploads are capped by that 500 MB volume and nothing backs them up
  automatically. `scripts/backup.sh` covers a VM path, not this host; take the
  dump with `pg_dump` against the database and `tar` the volume, as
  `docs/11-backup-and-security.md` describes in principle.
- The app throttles sign-in per client IP and does not trust
  `X-Forwarded-For`, so behind Railway's edge every request shares one IP: 20
  sign-ins per 5 minutes for the whole service. Fix before real merchants use it.

## Backups

The dump must come from a `pg_dump` at least as new as the server (Railway runs
PostgreSQL 18). Run it inside the database container rather than from a laptop
with an older client:

```bash
railway ssh --service Postgres -- \
  "pg_dump -U postgres -d railway --format=custom --no-owner --no-privileges -f /tmp/db.dump"
railway ssh --service Postgres -- "cat /tmp/db.dump" > database.dump
railway ssh --service api -- "tar -czf - -C /data uploads" > uploads.tar.gz
```

Then keep them somewhere that is not Railway.
