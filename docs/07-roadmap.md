# Roadmap: what is built, what is next, what is not ours to do

## Phase 0 - this repository (done)

- monorepo with seven clients, one API, one database, shared domain package
- PostgreSQL schema for identity, geography, merchants, catalog, orders,
  delivery, finance, payments, platform
- migrations that enforce tenant isolation, ledger immutability and balance
  integrity
- running NestJS API: auth, geo, catalog, orders, merchant console, finance,
  admin, health, Kashier webhook guards
- seed with the 27 governorates and demo data
- 71-check end-to-end smoke test against a real database

## Phase 1 - a marketplace one governorate can actually use

- customer web: storefront, cart, checkout, order tracking, address book
- merchant web: catalog management, order queue with live status, balances,
  settlement requests
- admin web: merchant approval, order oversight, settlement approval, audit log
- merchant onboarding: documents, payout account, commission plan per merchant
- notifications: SMS on order status, using the outbox and a provider
- one full governorate of real geography (Sohag) and 10-20 real merchants
- driver assignment: manual dispatch from the admin console

Exit test: a real order placed, prepared, delivered and settled, with the ledger
matching the bank.

## Phase 2 - scale and money

- Kashier live: hosted checkout, webhook verification against real events,
  refunds, reconciliation report
- driver app: offers, navigation handoff, cash reconciliation
- settlements: payout file, payout provider, VAT/withholding per an accountant
- Redis + BullMQ for the worker once volume justifies it (the outbox already
  gives the semantics; this is throughput)
- search (products across merchants), recommendations
- load test and security review before opening beyond one governorate

## Phase 3 - the native apps and the rest of Egypt

- signed builds and store listings (needs the user's developer accounts)
- multi-governorate operations, per-governorate pricing and courier fleets
- merchant mobile app, admin mobile app
- observability: tracing, error budget, on-call

## Not in this repository, by design

- company registration, tax filing, contracts: legal work, not code
- holding customer money: that is the licensed entity's job
- running production: it needs a server, a database and a bill, all of which are
  the owner's
- a signed APK or a Play Store listing: needs a developer account and a build
  pipeline with signing keys
