# Phase status

The running record of what is finished, what is outstanding and what was
deferred. Updated at the end of every phase, shipped with the phase archive.

Last updated: phase 4 (staff, money gating, pricing pipeline).

Test count: `./scripts/verify.sh` - **180 passed, 0 failed**.

## Finished and verified

| Area | What works |
| --- | --- |
| Foundation | Monorepo, one PostgreSQL database, row level security per merchant, 27 governorates, seeded geography, audit trail |
| Customer app | Browse by area, cart, order, tracking |
| Merchant app | Catalogue, orders, status transitions, live pricing preview API |
| Admin console | Merchant review, geography, orders, finance, staff, roles, audit |
| Staff | Email login, seven permissions enforced server-side per request, four seeded roles, role editor, no self-edit, no escalation, instant revocation |
| Money | Single pricing pipeline shared by preview, invoice and order; per-line rounding; no rate ships configured; fee rules scoped by category and seller type, effective-dated, snapshotted onto the order |
| Seller types | Business or individual chosen by the seller at registration; verification requirements are data, per seller type |
| Registration | Seller picks a type, sees the papers that type needs, applies; the store is created as a draft with the documents marked missing, one store per account |
| Screens | Admin rate sheet, seller price preview, customer invoice before confirming, seller-type choice |
| Ledger | Append-only, balanced double entry, zero lines never posted |

## Outstanding

1. The two registration flows are one screen today: the type is chosen and the store is created, but document upload and review are not built.
2. Selling from the seller app only; removing the seller entry from the customer app.
4. `Merchant.defaultCommissionBps` still defaults to 1000. Pricing no longer reads it, but the merchant profile and the admin list still display it, so an unused invented number is visible. Remove the column or make it nullable with no default.
5. Refunds and seller settlement of dues: designed, not built (see 10-finance-refunds-settlements.md).
6. Data backup and restore: designed, not built.
7. Account protection beyond staff lockout: 2FA, session listing, alerting on new devices.

## Deferred

- Real payment gateway. Kashier is a local stub: signature checks, replay window, idempotency and amount matching are implemented and tested, but no live key is configured and nothing talks to Kashier.
- Push notifications, driver app, ratings, search ranking.
- Deployment. Nothing is hosted; the project runs locally.

## Standing conditions

1. His accounts stay his: GitHub, domain, hosting, database. No account of ours is used for his project.
2. The repository is his, on his account, from the start.
3. No secret, key or password in the tree or in a message. `.env.example` holds placeholders only; `.env` is ignored.
4. No purchase and no paid plan without his explicit approval.
5. Every phase ends with an archive plus this note.
6. Every phase passes its tests before the next one starts.
7. Backup and restore, account protection, refunds and settlement are in scope, not later add-ons.
8. A phase is done when it runs, is tested, and he can see it.
