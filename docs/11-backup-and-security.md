# Backup, restore and account protection

## Backup

`./scripts/backup.sh [output-dir]` writes one timestamped directory holding:

- `database.dump` - `pg_dump --format=custom`, owner and privileges stripped so
  it restores into any database
- `uploads.tar.gz` - the uploaded files under `services/api/public/uploads`
- `manifest.json` - sha256 and size of both files, row counts for the tables that
  matter, and the merchant payable total, which is the money figure a restore has
  to reproduce

`DATABASE_URL_MIGRATE` must be set. Prisma-style `?schema=public` is stripped
before the archive tools see the URL, because they reject it.

## Restore

`TARGET_DATABASE_URL=... ./scripts/restore.sh <backup dir>` verifies both files
against the manifest before touching anything, restores the database and the
uploads, then compares every row count and the merchant payable total with the
manifest. Any mismatch exits non-zero: a restore that quietly drops rows is worse
than no restore.

## The test that makes it real

`./scripts/verify-backup.sh` runs, in order:

1. resets the working database to the seeded state, so the run is repeatable
2. backs it up, restores into a separate database, and runs the whole smoke suite
   against the restored copy without reseeding
3. creates real money movement (delivers an order, refunds part of it), backs
   that up, restores it, and requires the merchant payable total to come back
   identical
4. corrupts a copy of the archive and requires the restore to refuse it

If any of those fail, the backup path is not trustworthy and the script says so.

## Schedule and retention (the owner can change these)

| What | Suggested | Where |
| --- | --- | --- |
| Database and uploads | every 6 hours | cron on the host, e.g. `0 */6 * * * cd /srv/gari-go && ./scripts/backup.sh /var/backups/gari-go` |
| Keep | 14 daily, 8 weekly, 6 monthly | rotate by keeping the last N directories of each age |
| Off-machine copy | nightly | copy the newest backup to object storage; the manifest is small, the dump is what matters |
| Restore rehearsal | monthly | run `verify-backup.sh` against a scratch database |

Nothing in these scripts needs a paid service. The off-machine copy is the only
piece that needs somewhere to put the files, and that is the owner's choice.

## Account protection

In place and tested:

- passwords are hashed with scrypt and a per-account salt; the suite reads a
  stored hash and fails if it is not `scrypt$<salt>$<key>`
- password rules: at least eight characters with a letter and a digit, checked on
  registration and on change
- lockout after five wrong passwords for fifteen minutes, on customer and staff
  accounts; changing the email's case or padding it with spaces does not get
  around it, because the identifier is trimmed and lowercased before lookup
- changing a password requires the current one, refuses reusing it, and revokes
  every refresh session for the account; the suite proves the old refresh token
  and the old password both stop working
- every successful login, failed login and lockout is written to the audit trail
- security headers on every response: `nosniff`, `DENY` framing, `no-referrer`,
  a restrictive CSP, `no-store`, and HSTS in production

Known gaps, stated plainly:

- access tokens are revoked on password change: each account carries a token
  version, the token carries the version it was issued with, and the guard
  compares them on every request. The suite proves a token issued before the
  change is refused on the very next request. Staff accounts have the same
  version check and their own password-change endpoint at /auth/staff/password,
  which also revokes their refresh sessions.
- the web apps now sign in with cookies, not stored tokens: an access cookie and
  a refresh cookie are httpOnly and SameSite=Lax, Secure in production, and the
  refresh cookie only travels to the refresh route. A readable `gari_csrf`
  cookie carries the CSRF token, and a cookie-authenticated request that changes
  state must echo it in `x-csrf-token` or it is refused with 403. The mobile app
  keeps the bearer header and needs no CSRF token, which the suite checks in both
  directions.
- local development runs over http, where a Secure cookie would never be sent,
  so `secure` is set only when NODE_ENV=production. Nothing else changes between
  the two: the same cookies, the same CSRF check.
- no 2FA, no session listing for the user, no new-device alerts.
- the CSRF token lives in a readable cookie (double-submit). That is standard and
  it is checked on every state-changing cookie request, but it is not the same as
  a token bound to the session server-side.
