# Deploying Gari Go on an Oracle Cloud Always Free VM

English | [العربية](./DEPLOY-ORACLE-VM.ar.md)

> This kit targets a VM with systemd and Caddy. The same repository also deploys
> to Railway, where the image is built from the `Dockerfile` and `railway.toml`
> at the repository root; see [DEPLOY-RAILWAY.md](./DEPLOY-RAILWAY.md). Nothing
> in this file applies to that host.

This is the shortest honest path from a fresh Oracle VM to an HTTPS API that a
phone can use. It assumes Ubuntu 22.04 or 24.04, ARM (Ampere A1) or AMD, and no
domain name yet: an `sslip.io` hostname gives you real HTTPS without buying
anything.

Everything here is idempotent. If a step fails halfway, fix the cause and run
the same command again.

---

## What the server needs

| Piece | Why | Notes |
| --- | --- | --- |
| Node 20 | the API | installed by `install-server.sh` |
| Postgres 16 | the database | plain Postgres, no extensions |
| Caddy | HTTPS in front of the API | real certificate, automatic |
| A public IPv4 | so the phone can reach it | Oracle gives one per VM |
| Disk | seller documents | the boot volume is fine; a separate block volume is better |

The API itself needs about 120 MB of RAM and no background worker. It does not
run any scheduled jobs.

---

## 1. Create the VM (Oracle console, ~10 minutes)

1. Compute → Instances → **Create instance**.
2. Image: **Ubuntu 24.04** (or 22.04). Shape: `VM.Standard.A1.Flex` with 2 OCPU
   and 12 GB, or `VM.Standard.E2.1.Micro`. If Oracle says *out of host capacity*,
   try another availability domain, or the AMD micro shape.
3. **Pick a shape whose card says Always Free eligible, and read that label in
   the console before you create it.** Capacity for the Always Free shapes comes
   and goes by region, and a shape that is merely *covered by the trial credit*
   is not the same thing: it runs on the US$300 / 30-day credit and starts
   billing the moment the trial ends. The eligible shapes are the two above; if
   neither is offered in your region, stop and pick another region rather than
   taking a paid shape.
4. Add your SSH public key.
5. After it boots, note the **public IPv4 address**.
6. Networking → your VCN → Security List (or NSG): allow **TCP 80** and
   **TCP 443** from `0.0.0.0/0`. Port 22 is already allowed. Without this the
   certificate cannot be issued and nothing is reachable.

Your hostname, with no domain, is the IP with dots turned into dashes plus
`.sslip.io`:

```
130.61.12.34   ->   130-61-12-34.sslip.io
```

---

## 2. Put the code on the VM

From your machine, in the repository root:

```bash
rsync -a --delete \
  --exclude node_modules --exclude .next --exclude dist --exclude var \
  ./ ubuntu@130.61.12.34:/tmp/gari-go/
```

Then on the VM:

```bash
sudo mkdir -p /srv/gari-go
sudo rsync -a /tmp/gari-go/ /srv/gari-go/
sudo chown -R ubuntu:ubuntu /srv/gari-go
```

(The install script creates the `garigo` service user; the code directory is
read by that user, not written by it.)

---

## 3. Prepare the machine

```bash
cd /srv/gari-go
sudo GARI_HOST=130-61-12-34.sslip.io ./scripts/deploy/install-server.sh
```

It installs Node 20, Postgres 16, Caddy and the tools, creates the `garigo`
user, the `gari` database owner, the `gari_go` database, the uploads directory
outside the web root, `/etc/gari-go/api.env` with generated JWT secrets, the
systemd unit and the Caddy site, and opens 80/443 in `ufw`.

Config lives in `/etc/gari-go/deploy.env` (mode 600) and is **never
overwritten** by a re-run. Edit it there to change the hostname, the uploads
path, or the ports.

Uploads default to `/var/lib/gari-go/uploads`. To put them on a separate block
volume instead, mount it and set `GARI_UPLOADS_DIR=/mnt/gari-data/uploads` in
`deploy.env` before running the install script. The API process can write
nowhere else: the unit sets `ProtectSystem=strict` and allows exactly that
directory.

---

## 4. Build, migrate, seed, start

```bash
cd /srv/gari-go
sudo ./scripts/deploy/deploy-app.sh
```

That runs `pnpm install`, builds every package, generates the Prisma client,
runs `prisma migrate deploy` **as the database owner**, seeds (idempotent
upserts), sets the `gari_app` role password to match the environment, restarts
`gari-go-api`, and waits for `/api/v1/health`.

Use `--no-seed` on later runs if you do not want the seed touched.

### The demo accounts get a new password

The password in the README (`Passw0rd!23`) is for a laptop. This host answers to
the internet, so `deploy-app.sh` generates a different 16-character password for
all four seeded accounts (two sellers, the customer, the admin), stores it in
`/etc/gari-go/demo-credentials.txt` (mode 640, `root:garigo`) and prints it once
at the end of a successful deploy. Hand that to the owner privately; do not put
it in a message that travels with a screenshot or in the repo.

It is generated once and reused on later deploys, so it does not change under
him. To force a new one:

```bash
sudo ./scripts/deploy/rotate-demo-password.sh --rotate
```

To leave the documented password in place on purpose (a private test box):

```bash
sudo ./scripts/deploy/deploy-app.sh --keep-demo-password
```

Rotating also bumps each account's token version, so sessions issued under the
old password stop working immediately.

Check it is alive on the box:

```bash
systemctl status gari-go-api
journalctl -u gari-go-api -n 50 --no-pager
curl -s http://127.0.0.1:4000/api/v1/health
```

---

## 5. Prove it from outside

From your machine (or the VM, it does not matter):

```bash
./scripts/deploy/verify-deployment.sh https://130-61-12-34.sslip.io
```

It prints one `PASS`/`FAIL` line per check and exits non-zero if anything
failed:

- `/api/v1/health` answers 200 with the database up and 27 governorates seeded
- the transport is HTTPS (a phone refuses plain HTTP)
- the seeded seller signs in and reads their own store over the public URL
- a customer signs in, reads their address, places a real order and reads it back
- a seller's uploaded document comes back to its seller, is refused without a
  token (401) and refused for another customer (403)
- no static path (`/media/...`, `/uploads/...`, `/files/...`) serves that
  document

### The production gate, checked on the deployed instance

The last two groups of checks are the uploads gate, and they run against the
real server, not a local one. To do it by hand as well:

```bash
# 1. upload as the seller (returns 201)
PW=$(sudo sed -n 's/^password=//p' /etc/gari-go/demo-credentials.txt)
TOKEN=$(curl -s https://HOST/api/v1/auth/login -H 'content-type: application/json' \
  -d "{\"phone\":\"+201000000001\",\"password\":\"$PW\"}" | jq -r .accessToken)
MID=$(curl -s https://HOST/api/v1/auth/login -H 'content-type: application/json' \
  -d "{\"phone\":\"+201000000001\",\"password\":\"$PW\"}" | jq -r '.user.merchantIds[0]')
curl -s -o /dev/null -w '%{http_code}\n' https://HOST/api/v1/merchant/verifications/STORE_FRONT_PHOTO/file \
  -H "authorization: Bearer $TOKEN" -H "x-merchant-id: $MID" \
  -H 'content-type: application/pdf' -H 'x-file-name: check.pdf' --data-binary @check.pdf

# 2. without a token it must be 401, with another customer's token 403
curl -s -o /dev/null -w '%{http_code}\n' https://HOST/api/v1/merchant/verifications/STORE_FRONT_PHOTO/file

# 3. the file must not exist as a static path (all 404)
for p in media/products/check.pdf uploads/check.pdf uploads/sellers/check.pdf files/check.pdf; do
  curl -s -o /dev/null -w "$p %{http_code}\n" "https://HOST/api/v1/$p"
done
```

On the VM, confirm where the bytes actually are:

```bash
sudo find /var/lib/gari-go/uploads -type f | head
sudo -u garigo test -r /var/lib/gari-go/uploads && echo "readable only by the service user"
```

The directory is `750`, owned by `garigo`, outside `/srv/gari-go` and outside
any web root, and Caddy answers 404 for `/uploads/*`, `/var/*`, `/srv/*`,
`/files/*` and `/documents/*` before the request ever reaches the API.

---

## 6. Point the merchant app at it

One line, in `apps/merchant-app/eas.json`, in the `preview` profile:

```json
"env": { "GARI_API_URL": "https://130-61-12-34.sslip.io/api/v1" }
```

Then:

```bash
pnpm --filter @gari-go/merchant-app build:android
```

`app.config.js` reads `GARI_API_URL` and writes it into `extra.apiUrl`, which
is what the app uses on start. If you build without setting it, the app falls
back to the placeholder in `app.json`, which will not connect. A build with the
wrong value can still be rescued on the sign-in screen: the API field there is
editable before signing in.

---

## 7. Day two

```bash
# logs
journalctl -u gari-go-api -f
journalctl -u caddy -f

# restart after a code change
cd /srv/gari-go && sudo ./scripts/deploy/deploy-app.sh --no-seed

# backups (database + uploads, verified)
sudo ./scripts/backup.sh /var/backups/gari-go
```

### The VM is not a backup

A dump that lives only on the VM is not a backup: it is deleted with the
instance, and it is readable by anything that gets root on the box. The database
dump and the uploads archive have to leave the machine.

`./scripts/backup.sh /var/backups/gari-go` writes one timestamped directory
holding the database dump, the uploads, and a manifest. Then pull it:

```bash
# from your machine, after each backup
rsync -a --delete ubuntu@130.61.12.34:/var/backups/gari-go/ ~/gari-go-backups/
```

Where to put it: anywhere that is not this VM. The owner's own machine is
enough for now; a second Always Free instance or any storage he already pays for
is better, because a laptop that dies takes the backup with it. Keep the last
few and check one now and then with `TARGET_DATABASE_URL=... ./scripts/restore.sh
<backup dir>` on a scratch database, which is exactly what
`./scripts/verify-backup.sh` does.

Cron on the VM, as `docs/11-backup-and-security.md` describes:

```
0 */6 * * * cd /srv/gari-go && ./scripts/backup.sh /var/backups/gari-go
```

The uploads directory is part of that archive; if it lives on a mounted volume,
make sure the volume is mounted before the job runs. And keep the rsync running
from your side: a cron on the box that nobody collects from is a copy, not a
backup.

---

## What this deployment is not

- **No card payments.** `PAYMENTS_CARD_ENABLED` is unset, so the card option
  stays off and only cash on delivery is offered. That matches the phase note:
  Kashier is untested against a real account.
- **No custom domain.** `sslip.io` is fine for a trial. A real domain is a DNS
  record plus one line in `deploy.env` and a re-run of the install script.
- **One machine, no redundancy.** If the VM dies, the API is down. Backups are
  the recovery path, not a second node.
- **Oracle may reclaim an idle Always Free instance** if, over seven days, its
  95th-percentile CPU, network and memory all stay under 20%. A used API stays
  above that; a forgotten one might not.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `out of host capacity` in Oracle | try another availability domain, or the AMD micro shape |
| Caddy serves nothing, certificate never issued | ports 80/443 still closed in the Security List/NSG, or the hostname does not resolve |
| `502` from Caddy | the API is down: `systemctl status gari-go-api`, then `journalctl -u gari-go-api -n 80` |
| `prisma: cannot find module '.prisma/client'` | `pnpm db:generate` did not run; re-run `deploy-app.sh` |
| sign-in works locally, fails on the phone | the build is using the placeholder `apiUrl`; set `GARI_API_URL` and rebuild |
| `permission denied for table ...` | migrations ran as the wrong role; run `deploy-app.sh` again, it uses `DATABASE_URL_MIGRATE` |
| uploads disappear after a restart | `UPLOADS_DIR` points at a temporary path; move it under `/var/lib/gari-go` or a mounted volume |
