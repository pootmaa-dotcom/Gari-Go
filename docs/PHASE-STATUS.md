# Phase status

The running record of what is finished, what is outstanding and what was
deferred. Updated at the end of every phase, shipped with the phase archive.

Last updated: phase 4 (staff, money gating, pricing pipeline).

Test count: `./scripts/verify.sh` - **263 passed, 0 failed**. `./scripts/verify-backup.sh` proves the backup path.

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
| Seller documents | Seller submits each paper, sees the reviewer's reason when refused, resubmits; reviewer approves or rejects with a reason; both audited. Opening the store is refused until every required paper is approved |
| Refunds | Proportional reversal priced from the order's snapshot, its own balanced entry, never an edit of the original |
| Settlements | Preview, frozen lines, approval step with its own actor, payout with a bank reference |
| Ledger replay | Rebuilding a merchant balance from ledger lines and comparing to the stored balance, as an endpoint the tests assert |
| Backup and restore | Timestamped backup with a manifest, a restore that verifies the archive and compares row counts and the merchant payable total, and a test that runs the suite on a restored copy and proves money survives (docs/11) |
| Account protection | scrypt hashing, password rules, lockout that ignores case and whitespace, password change revoking access and refresh tokens for customers and staff alike, every login attempt audited, security headers (docs/11) |
| Cookie sessions | The three web apps sign in with httpOnly SameSite cookies; state-changing cookie requests need the CSRF token; the mobile app keeps the bearer header |
| Screens | Admin rate sheet, seller price preview, customer invoice before confirming, seller-type choice |
| Ledger | Append-only, balanced double entry, zero lines never posted |
| Selling only from the seller app | A customer account is refused on every seller route; the customer app has no seller route, link or invitation, checked by the suite |

## Outstanding

1. Documents are submitted as a value plus a link, not an upload. There is no file storage yet, so the reviewer opens the link; an upload with a private store is the next step.
2. The mobile apps are not built.
5. Data backup and restore: designed, not built.
7. No 2FA, no session listing, no new-device alerts. The CSRF token is a double-submit cookie rather than a server-bound token.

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
