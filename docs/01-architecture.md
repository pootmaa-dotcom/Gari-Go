# Architecture

One backend, one database, seven clients. Everything a client can do goes
through the API; nothing talks to PostgreSQL directly except the API and the
worker.

```
                    ┌──────────────────────────────┐
   customer-web ──┐ │                              │
   merchant-web ──┼─▶   services/api  (NestJS)     │──▶ PostgreSQL 16
   admin-web    ──┤ │   /api/v1                    │    (one database,
   customer-app ──┤ │                              │     row level security)
   merchant-app ──┤ │   modules:                   │
   admin-app    ──┤ │   auth  geo  catalog  orders │──▶ Kashier (Phase 2)
   driver-app   ──┘ │   merchant  payments  finance│
                    │   admin  health              │
                    └──────────────┬───────────────┘
                                   │ outbox_events
                                   ▼
                    ┌──────────────────────────────┐
                    │  services/worker             │──▶ SMS / push / email
                    │  notifications, settlements  │
                    └──────────────────────────────┘
```

## The pieces

| Path | What it is | Talks to |
| --- | --- | --- |
| `apps/customer-web` | Next.js storefront: browse merchants, cart, checkout, order tracking | API, public endpoints + customer token |
| `apps/merchant-web` | Next.js seller console: catalog, orders, balances, settlements | API, merchant token + `X-Merchant-Id` |
| `apps/admin-web` | Next.js platform console: merchants, orders, drivers, settlements, audit | API, admin token |
| `apps/driver-web` | Next.js courier screen: assigned deliveries, pickup, delivered, cash owed. The same screen the native app renders | API, driver cookie |
| `apps/customer-app` | Expo app for customers | same API |
| `apps/merchant-app` | Expo app for sellers | same API |
| `apps/admin-app` | Expo app for platform staff | same API |
| `apps/driver-app` | Expo app for couriers | same API |
| `services/api` | The only backend. NestJS, TypeScript, Prisma | PostgreSQL |
| `services/worker` | Background jobs drained from `outbox_events` | PostgreSQL, providers |
| `packages/db` | Prisma schema, migrations, seeds | PostgreSQL |
| `packages/shared` | Domain code: money, commission, ledger, order state machine, typed API client. Kashier signature helpers are the `@gari-go/shared/server` entry so `node:crypto` never reaches a browser bundle | nothing (no React, no Prisma) |
| `packages/ui-web` | React + Tailwind components for the three websites | React |
| `packages/ui-mobile` | React Native components for the four apps | React Native |
| `packages/config` | tsconfig presets, Tailwind preset | build tools |

### Why the shared package is separate from the UI packages

`packages/shared` is pure TypeScript. It has no React, no React Native and no
Prisma import, so the same commission calculation, the same order state machine
and the same money formatting run in a browser, in a phone app and on the
server. The UI is split in two because a Tailwind `<div>` and a React Native
`<View>` are not interchangeable: `ui-web` and `ui-mobile` both depend on
`shared`, and neither depends on the other.

## How a request flows

A cash-on-delivery order, end to end:

1. **customer-web** `POST /api/v1/orders` with the customer's JWT, the merchant
   slug, the address id and the cart lines.
2. **AuthGuard** verifies the JWT and attaches the user. **MerchantContextGuard**
   is not involved: this is a customer call.
3. **OrdersService** reads the merchant and the products in *platform* scope
   (public catalog data), reads the address in *customer* scope, and computes:
   - line totals from the database prices, never from the request body
   - the delivery fee from the merchant's zone that covers the address, walking
     the administrative tree (a zone on a city covers its districts)
   - the commission from the merchant's active rule, falling back to the
     platform rule, and freezes rate and amount onto the order
4. The order, its items, its first status event, its payment row and its
   delivery row are written in one transaction in *merchant* scope, and tracked
   stock is decremented with a stock movement row.
5. The merchant confirms, prepares, hands over and delivers. Each transition is
   checked against the state machine in `packages/shared`.
6. On `DELIVERED` for a cash order, **FinanceService** posts one balanced
   journal entry (cash in transit / merchant payable / platform revenue /
   delivery payable) and updates the merchant's balance projection.
7. `outbox_events` rows carry the customer notifications to the worker. The API
   never blocks a request on an SMS.

## Scopes: the three ways the API touches the database

Every query runs inside one of three wrappers on `PrismaService`:

| Wrapper | Sets | Used by |
| --- | --- | --- |
| `runAsPlatform(tx => …)` | `app.current_merchant = 'platform'` | admin console, public catalog, webhooks |
| `runAsMerchant(id, tx => …)` | `app.current_merchant = '<id>'` | merchant console, order writes |
| `runAsCustomer(id, tx => …)` | `app.current_customer = '<id>'` | customer orders and addresses |

The database enforces these with row level security. A query that forgets the
wrapper sees nothing, which is the safe failure. See
[03-multi-tenancy.md](03-multi-tenancy.md).

## Why these technologies

- **NestJS** because the marketplace has clear domain modules (orders, payments,
  finance) and Nest's module and guard system keeps permissions in one place.
- **Prisma** for typed queries and reviewable migrations. The tenant, ledger and
  immutability rules that Prisma cannot express are hand-written SQL migrations,
  checked into the repo next to the schema.
- **PostgreSQL** because the finance system needs transactions, `BIGINT` money,
  unique constraints for idempotency and row level security. Those four are the
  reason not to use a document store.
- **Next.js** for the websites: server rendering for the storefront, one
  deployment target, and the same TypeScript as the rest.
- **Expo** for the apps: one codebase per role, and the same `shared` package.
- **Postgres outbox instead of Redis in v1** so the first version runs with one
  dependency. `services/worker` drains `outbox_events`; adding BullMQ later
  changes the transport, not the tables or the API.

## What is deliberately not here yet

No Redis, no message broker, no file uploads (R2), no search engine, no
Kashier API calls, no push notifications, no driver dispatch algorithm. Each has
a defined place in the schema or the module layout and is scheduled in
[07-roadmap.md](07-roadmap.md).
