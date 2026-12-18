# Kashier payments: the hardening design, and what is actually built

Phase 0 ships **no live payment integration**. There are no Kashier API calls,
no credentials and no card data anywhere in this repository. What exists is the
hard part of a payment integration: the webhook path, with the guards that stop
the three ways webhooks get abused.

Card payments are behind a switch, and the switch is off unless a deployment
turns it on **and** gives it a secret:

```
PAYMENTS_CARD_ENABLED=false   # the switch, off by default
KASHIER_MODE=disabled         # no gateway endpoint configured
KASHIER_WEBHOOK_SECRET=       # empty: the webhook refuses to run
```

No key, merchant id or secret is in this repository, and none is written into
code. They are read from the environment only. An API with none of them starts
normally and serves cash orders exactly as it did before the payment work: the
suite proves that on a second instance started with the switch off (card order
refused with a `400` that says the switch is off, cash order created, webhook
`503`), and on the main instance with the switch on.

## The flow, when it is switched on

1. The customer picks card at checkout. The API creates the order and a
   `payments` row in `PENDING`, then asks Kashier for a hosted checkout session
   (Phase 2) and stores the returned reference.
2. The customer pays on Kashier's page. The browser returns to our return URL,
   **which we do not trust**: it only shows a waiting screen.
3. Kashier calls `POST /api/v1/webhooks/kashier`. That call is the only thing
   that can mark an order paid.

## Guard 1: the signature

`packages/shared/src/kashier.ts`:

- canonical form: drop `signature` and `mode`, drop empty values, sort keys,
  join as `key=value&…`
- `HMAC-SHA256(canonical, webhook secret)`, compared with `timingSafeEqual`,
  never with `===`
- a missing secret fails closed
- the timestamp must be within `KASHIER_ALLOWED_CLOCK_SKEW_SECONDS` (default
  300) so an old captured callback cannot be replayed tomorrow

`canonicalPayload` is one function on purpose: Kashier's exact canonical string
must be confirmed against a real sandbox event before go-live, and there is
exactly one place to change.

## Guard 2: idempotency

`payment_webhook_events.fingerprint` is unique. The fingerprint is
`sha256(eventId | canonical payload)`.

The insert of that row is the lock. Two concurrent deliveries of the same event:
one insert wins, the other hits the unique constraint and is recorded as
`DUPLICATE` and returns `200` without touching the order. Kashier retries are
therefore free.

The posting side is idempotent too: `journal_entries` has a unique
`(sourceType, sourceId, kind)`, so even if a handler ran twice the books would
not move twice.

## Guard 3: replay and poisoning

- Only a **verified** delivery may claim the fingerprint. A callback with a bad
  signature is recorded with a throwaway fingerprint and `REJECTED`. Otherwise
  an attacker could POST a garbage copy first and make the genuine callback look
  like a duplicate.
- The clock skew window closes the "capture and replay later" path.
- Every delivery is stored: payload, source IP, signature validity, status,
  attempt count. Rejected deliveries are evidence, not silence.

## What the code does today

`POST /api/v1/webhooks/kashier`:

1. refuses if the gateway is not configured (`503`)
2. rejects nested payloads and non-scalar fields (`400`)
3. verifies the signature and the timestamp
4. records the delivery, deduplicates on the fingerprint
5. resolves the order by `merchantOrderId`
6. updates `payments` and `orders.paymentStatus` **inside the merchant's
   transaction**, so tenant isolation applies to the write too

7. refuses the move if the payment state does not allow it (see below), keeping
   the raw event with the reason and answering `200` so the gateway stops
   retrying a decision we are not going to change

The smoke test proves: unsigned → `401`, tampered amount → `401`, stale
timestamp → `401`, unknown order → `404`, valid → `processed`, identical replay
→ `duplicate`, and a fresh `PAID` event after a full refund → `ignored` with the
order still `REFUNDED` and the ledger still balanced.

## The payment state, and the moves it allows

`packages/shared/src/payment-state.ts` holds one table:

| From | May move to |
| --- | --- |
| `PENDING` | `AUTHORIZED`, `PAID`, `FAILED`, `CANCELLED` |
| `AUTHORIZED` | `PAID`, `FAILED`, `CANCELLED` |
| `PAID` | `REFUNDED`, `PARTIALLY_REFUNDED` |
| `FAILED` | `PENDING`, `AUTHORIZED`, `PAID`, `CANCELLED` |
| `PARTIALLY_REFUNDED` | `REFUNDED` |
| `CANCELLED`, `REFUNDED` | nothing |

Two decisions worth naming. `FAILED` is not terminal, because a card attempt can
fail and the customer can try again on the same order. `REFUNDED` and
`CANCELLED` are terminal, because money that has been given back must never
become captured again by a late or replayed callback. The same state is what the
customer, the merchant and the admin console display; they read one field.

The payment fee rule (`PAYMENT_FEE`) is applied by the one pricing function and
is skipped for cash: a card order carries the fee, a cash order has no such
line. The suite configures a 1.5% customer-borne payment fee, then asserts the
card quote carries it, the cash quote does not, and the difference between the
two customer totals is exactly that fee.

## Before this takes real money

This has never been run against a real Kashier account: there is no account yet.
Everything below is tested against a local stub only.

- confirm the canonical string against a real sandbox callback
- confirm the status vocabulary (`mapKashierStatus` is a guess at their strings)
- handle partial refunds and chargebacks
- store and rotate the webhook secret in a secret manager, not in `.env`
- an independent security review of the checkout and webhook path
- load test the webhook endpoint: retries arrive in bursts
