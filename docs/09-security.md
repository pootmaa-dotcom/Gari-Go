# Security: what is defended, what is not, what needs a professional

This document is meant to be uncomfortable to read. It lists what an attacker
would try and where this codebase stands today.

## Defended now

| Area | What is in place |
| --- | --- |
| Passwords | scrypt with a per-user salt, never reversible, constant-time compare |
| Sessions | short-lived access JWT, rotating refresh token, only the hash stored |
| Authorization | role guard plus merchant membership re-checked per request |
| Tenant isolation | row level security in the database, forced, default-deny |
| Money | integer piastres, balanced double-entry, append-only ledger, unique posting keys |
| Webhooks | HMAC verification in constant time, clock-skew window, unique fingerprint, rejected deliveries recorded |
| Order totals | computed from database prices, never from the request body |
| State changes | order state machine, illegal transitions refused |
| Admin actions | audit log rows for status changes |
| Errors | uniform shape with a request id, no stack traces to clients, 5xx logged |

## Not defended yet (known, deliberate, Phase 1/2 work)

- **Rate limiting.** No per-IP or per-phone limits on login, register or order
  creation. An attacker can brute-force passwords slowly and spam orders.
- **Phone verification.** `isPhoneVerified` exists but no OTP is sent, so anyone
  can register any phone number.
- **Secrets.** They live in environment variables. No rotation, no vault, no
  per-environment separation beyond `.env`.
- **Transport.** HTTPS is the deployment's job; nothing here forces it.
- **File uploads.** Not implemented, so no image validation or malware scanning.
- **Card data.** Never touches this system by design (hosted checkout), but the
  refund and chargeback paths do not exist yet.
- **CSRF.** The API is token-based, so CSRF is limited, but the cookie story is
  not defined because cookies are not used yet.
- **Audit coverage.** Only merchant status changes are logged. Order and finance
  changes are traced by their own tables, not by a unified audit trail.
- **Dependency risk.** No automated scanning in CI yet.

## Before real customers and real money

1. A security review by someone who does this professionally, focused on the
   checkout, webhook and settlement paths.
2. Load testing of the webhook endpoint and the order creation path.
3. OTP on registration, rate limits everywhere, and a lockout policy.
4. A secrets manager, and no secret in `.env` on a server.
5. Backups with a tested restore, and a documented recovery time.
6. A pen test on the merchant console, because that is where one seller could
   try to reach another's data.

I can build all of the above. What I cannot do is sign off that it is safe. That
signature needs a human specialist and, for payments, the acquirer's own review.
