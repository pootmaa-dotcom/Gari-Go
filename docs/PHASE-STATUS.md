# Phase status

The running record of what is finished, what is outstanding and what was
deferred. Updated at the end of every phase, shipped with the phase archive.

Last updated: phase 8 (seller document uploads, consolidation).

Test count: `./scripts/verify.sh` - **380 passed, 0 failed**. `./scripts/verify-backup.sh` proves the backup path.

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
| Card payments | A switch, off by default: with it off a card order is refused with a reason and cash is untouched; with it on a card order is accepted with its payment `PENDING` and only a signed callback can mark it paid |
| Payment webhook | Signature in constant time, replay window, unique fingerprint for retries, unknown order refused, raw event stored for replay, and a payment state that only moves forward: a `PAID` event after a refund is kept but ignored, and the order stays refunded |
| Payment state | One field, shown the same to customer, merchant and admin; `REFUNDED` and `CANCELLED` are terminal, `FAILED` can be retried |
| Payment fee | The same pricing pipeline adds the payment fee to card orders and never to cash; proven end to end on the two quotes |
| Seller document uploads | A seller sends the paper as a file (PDF, JPEG or PNG, up to 5 MB) or as a link; the type is checked before a byte is read and the size while it is read; the bytes go to the uploads directory the backup already archives and the row keeps only where the file is. The seller reads the file back, the reviewer opens it with MERCHANTS_REVIEW, and neither a wrong type nor an oversized file is accepted. A restored backup serves the uploaded file back with the same hash. The row keeps the name the seller's own file had, and a name carrying a path is cut to its base. The files sit outside every web root (`var/uploads`), no directory is served statically, and reads go only through the guarded endpoint that checks the caller is the submitting seller or a reviewer |
| Brand palette | Taken from his own design pages (`design-reference/`), which are kept byte for byte: slate page, white surfaces, #0A1628 dark surfaces, gold #f59e0b as a fill with near-black text, teal for accent and success, Cairo. Two rules are enforced by the tokens: gold is never small text on white, and nothing sits on gold in white. Every contrast pair used is AA or better. One file: `packages/config/tailwind/preset.js` |
| Screens | Admin rate sheet, seller price preview, customer invoice before confirming, seller-type choice, admin driver and assignment screen, driver screen, customer order with the driver on it |
| Ledger | Append-only, balanced double entry, zero lines never posted |
| Selling only from the seller app | A customer account is refused on every seller route; the customer app has no seller route, link or invitation, checked by the suite |

## Outstanding

1. The mobile apps are not built. The driver's screen exists as a web app; the Expo app has no APK (docs/MOBILE-BUILD.md).
2. No 2FA, no session listing, no new-device alerts. The CSRF token is a double-submit cookie rather than a server-bound token.
3. Uploaded documents sit in a local directory, not object storage, and there is no virus scan or image normalisation on them. Fine for one machine; a deployment needs both.
4. Push notifications are not built, so nothing tells the customer or the driver that a status changed; the customer's order page refreshes itself every five seconds instead.
5. **Production gate, re-check on the real deployment.** Seller documents must never be reachable by URL. Locally this is proven: no static mount exists, the files live outside the web root, and the suite asserts that every static variant of the stored path is a 404, that an anonymous request is a 401, that another seller is a 404, and that the owner and a reviewer get the bytes. That proof has to be repeated against whatever actually serves the deployment (a reverse proxy with its own static rules, object storage with its own ACLs, a bucket someone makes public by accident). Do not treat the local result as covering it.
6. Known cosmetic limitation: the file picker on the seller's documents screen is the browser's own control, so its label reads "Choose File / No file chosen" in English on an Arabic screen. Relabelling it means building a custom upload button; it does not affect what is uploaded, which the row shows by name, type and size.

## What needs him, and nothing else can settle

1. **Push.** The GitHub token needs Contents read and write on Gari-Go before anything goes up.
2. **The APK.** Needs a machine with more memory than this one, or EAS Build on his own Expo account.
3. **Real card payments.** Need his Kashier account and its keys; until then the switch stays off and the stub is all that is tested.
4. **The numbers.** The commission, service fee, payment fee, delivery and tax rates are his; nothing ships configured and the platform shows "غير مُعرّف" until he sets them.

## Deferred

- Real payment gateway. Kashier is a local stub: signature checks, replay window, idempotency, amount matching and the payment state machine are implemented and tested, but no live key is configured, nothing talks to Kashier, and none of it has ever run against a real Kashier account (there is not one yet). The canonical signing string and their status vocabulary are still guesses to confirm against a real sandbox callback (docs/05).
- Push notifications, ratings, search ranking.
- The native driver app. The driver's screen ships as a web app (port 3003) and is what the capture shows; the Expo app is written but no APK is built (docs/MOBILE-BUILD.md).
- Deployment. Nothing is hosted yet: the project runs locally, and the Oracle
  Always Free deployment kit is written and tested locally
  (`docs/DEPLOY-ORACLE-VM.md`, `scripts/deploy/`). No account was created and
  nothing was deployed.

## Standing conditions

1. His accounts stay his: GitHub, domain, hosting, database. No account of ours is used for his project.
2. The repository is his, on his account, from the start.
3. No secret, key or password in the tree or in a message. `.env.example` holds placeholders only; `.env` is ignored.
4. No purchase and no paid plan without his explicit approval.
5. Every phase ends with an archive plus this note.
6. Every phase passes its tests before the next one starts.
7. Backup and restore, account protection, refunds and settlement are in scope, not later add-ons.
8. A phase is done when it runs, is tested, and he can see it.
