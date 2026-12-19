# Security

Short version: the controls below are enforced in code and in the database, and
the last section lists what still needs a professional review before real money
moves. Nothing here is a claim of being "secure"; it is a list you can check.

## Enforced today

| Area | What is enforced | Where |
| --- | --- | --- |
| Passwords | scrypt, per-user salt, constant-time compare, minimum length and a digit | `services/api/src/common/tokens.ts` |
| Login brute force | 5 wrong passwords lock the account for 15 minutes; the lock is checked before the hash | `auth.service.ts` |
| Request throttling | per-IP limits: 20 auth calls / 5 min, 10 orders / min, 120 webhooks / min | `common/throttle.guard.ts` |
| Sessions | 15-minute access JWT, opaque refresh token stored only as a SHA-256 hash, rotated on every refresh, revocable per session | `auth.service.ts`, `refresh_sessions` |
| Authorisation | global auth guard, role guard, and merchant membership re-read from the database on every request | `common/guards.ts` |
| Tenant isolation | PostgreSQL row level security, forced, on every merchant table; child tables inherit through `EXISTS`; unset scope returns nothing | `packages/db/prisma/migrations/*_tenant_isolation*` |
| Customer isolation | a customer reads only their own orders and addresses | `*_customer_self_service` |
| Money integrity | integer piastres, balanced double-entry, append-only journal and lines, unique posting key per business event | `*_ledger_guards`, `*_shared_ledger_accounts` |
| Input validation | every field the API accepts is parsed and bounded in `common/validation.ts`; unknown types are rejected; body size capped at 1 MB (64 KB for forms) | `common/validation.ts`, `main.ts` |
| Order totals | computed from database prices, never from the request body | `orders.service.ts` |
| State changes | order state machine; illegal transitions refused with 400 | `packages/shared/src/order-state.ts` |
| Webhooks | HMAC verification in constant time, 5-minute clock window, unique fingerprint, rejected deliveries cannot claim the fingerprint | `payments.service.ts` |
| Audit trail | every sensitive admin action writes an `admin_audit_logs` row: merchant status, order status by admin, commission rule, settlement payout | `common/audit.service.ts` |
| Security headers | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, restrictive CSP, HSTS in production, `Cache-Control: no-store` | `common/security-headers.ts` |
| XSS | API serves JSON only; the web apps render through React, which escapes by default; no `dangerouslySetInnerHTML` anywhere | `apps/*` |
| CSRF | no cookie-based auth, so no CSRF surface; tokens travel in the `Authorization` header. If cookies are added later this must be revisited with `SameSite` plus a CSRF token | design |
| Least privilege | the API connects as `gari_app`: not a superuser, not the table owner, no DDL, subject to RLS. Migrations use a separate owner URL | migrations, `docs/08-local-development.md` |
| Secrets | never committed; `.env.example` holds placeholders; the vault holds real credentials outside the repo | `.gitignore` |
| Dependency scanning | `pnpm audit` is available and documented below | this file |

## Backup and restore

```bash
# nightly, kept off the database host
pg_dump --format=custom --no-owner --file=gari-go-$(date +%F).dump "$DATABASE_URL_MIGRATE"

# restore into a fresh database, then verify the ledger
createdb gari_go_restore
pg_restore --no-owner --dbname=gari_go_restore gari-go-2026-12-18.dump
psql gari_go_restore -c "select direction, sum(\"amountMinor\") from ledger_lines group by direction"
```

The ledger check is the restore test: debits must equal credits, and the sum per
`MERCHANT_PAYABLE` account must match `merchant_balances`. A backup that has not
been restored is not a backup.

## Dependency and static analysis

```bash
pnpm audit --audit-level high          # dependency advisories
pnpm --filter @gari-go/api exec tsc -p tsconfig.json --noEmit   # type safety
node --test packages/shared/test       # domain unit tests
./scripts/verify.sh                    # migrations, seed, API, 71-check smoke test
```

CI was removed from this repository on purpose: the first workflow I shipped
could not be exercised from here, and a red check on the owner's repo is worse
than none. Wire these four commands into any CI provider; they are the whole
pipeline.

## Before real money: needs a professional review

1. **Independent security review** of checkout, webhook and settlement paths.
2. **Kashier canonical string and status vocabulary** confirmed against real
   sandbox events; refunds and chargebacks implemented.
3. **Phone verification (OTP)** and account recovery, which do not exist yet.
4. **Distributed rate limiting** (the current throttle is per process) and a
   shared lockout store.
5. **Secrets manager** with rotation, and no `.env` on a server.
6. **Backups verified by an actual restore**, with a stated recovery time.
7. **Penetration test** on the merchant console, where one seller could try to
   reach another's data.
8. **Load test** of the webhook endpoint and order creation.
9. **Image upload scanning** before product photos are served publicly.
10. **Legal**: PCI scope, data retention, and the consumer-protection rules that
    apply to a marketplace in Egypt.

Until those are done, this is a well-defended prototype, not a payment system.
