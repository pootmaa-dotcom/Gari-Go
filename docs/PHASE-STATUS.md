# Phase status

The running record of what is finished, what is outstanding and what was
deferred. Updated at the end of every phase, shipped with the phase archive.

Last updated: phase 6 (drivers, delivery and cash reconciliation).

Test count: `./scripts/verify.sh` - **299 passed, 0 failed**. `./scripts/verify-backup.sh` proves the backup path.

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
| Drivers | The owner creates a driver tied to a governorate and markaz, and deactivates one; a deactivated driver cannot be assigned work or open their screen |
| Assignment | An accepted order is given to one driver at a time from the admin screen; a second assignment of the same order is refused with 409, an unaccepted order and a deactivated driver with 400 |
| Driver screen | The driver's own view: address, the customer's note, the cash to collect, and the one action that moves the delivery on (pickup, then delivered). Nothing else is on it |
| Cash on delivery | Marking delivered records the cash against the driver; the outstanding figure is what they collected minus what they handed in, computed from both records every time, never stored as a running guess. Handing in more than is owed is refused |
| Customer view | Once a driver is assigned the customer sees the driver's name and phone; the order page refreshes itself every five seconds while the order is live, so the status moves without a pull |
| Refused states | Delivering before pickup, delivering twice, assigning a deactivated driver, assigning an order the merchant has not accepted, handing in more cash than is owed: each one is a named test in the suite |
| Screens | Admin rate sheet, seller price preview, customer invoice before confirming, seller-type choice, admin driver and assignment screen, driver screen, customer order with the driver on it |
| Ledger | Append-only, balanced double entry, zero lines never posted |
| Selling only from the seller app | A customer account is refused on every seller route; the customer app has no seller route, link or invitation, checked by the suite |

## Outstanding

1. Documents are submitted as a value plus a link, not an upload. There is no file storage yet, so the reviewer opens the link; an upload with a private store is the next step.
2. The mobile apps are not built.
7. No 2FA, no session listing, no new-device alerts. The CSRF token is a double-submit cookie rather than a server-bound token.

## Deferred

- Real payment gateway. Kashier is a local stub: signature checks, replay window, idempotency and amount matching are implemented and tested, but no live key is configured and nothing talks to Kashier.
- Push notifications, ratings, search ranking.
- The native driver app. The driver's screen ships as a web app (port 3003) and is what the capture shows; the Expo app is written but no APK is built (docs/MOBILE-BUILD.md).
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
