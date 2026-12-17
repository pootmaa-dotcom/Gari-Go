# Money: commissions, balances, dues, settlements, ledger

The requirement was a precise financial system for commissions, balances, dues,
settlements and an audit trail. This is double-entry bookkeeping, with the
database as the referee.

## Principles

1. **Money is an integer.** `BIGINT` piastres. `0.1 + 0.2` is not `0.3` and a
   marketplace cannot absorb that.
2. **Nothing is edited.** `journal_entries` and `ledger_lines` reject `UPDATE`
   and `DELETE` with a database trigger. A correction is a new reversing entry
   that points at what it corrects.
3. **Every entry balances.** `sum(debits) == sum(credits)`, checked in code
   before the insert and checkable across the whole database with
   `GET /api/v1/admin/finance/integrity`.
4. **Rates are frozen per order.** The order stores `commissionRateBps` and
   `commissionMinor`. Changing a rule tomorrow does not rewrite yesterday's
   settlement.
5. **Balances are a projection.** `merchant_balances` is a cache that the
   database maintains from the lines. It can be rebuilt from the ledger at any
   time; it is never the source of truth.

## The chart of accounts

| Account | Kind | Meaning |
| --- | --- | --- |
| `CASH_IN_TRANSIT` | asset, shared | cash the courier has collected but the platform has not settled |
| `MERCHANT_PAYABLE` | liability, per merchant | what the platform owes the seller |
| `PLATFORM_REVENUE` | revenue, shared | commission earned |
| `DELIVERY_PAYABLE` | liability, shared | the courier's share of the delivery fee |
| `CUSTOMER_REFUND_CLEARING` | asset, shared | refunds issued and not yet reconciled |
| `MERCHANT_RECEIVABLE` | asset, per merchant | money a seller owes the platform (chargebacks, penalties) |

A merchant's payable balance grows with `CREDIT` and shrinks with `DEBIT`, which
is the accounting convention: a payable is a liability of the platform.

## Commission

A rule has a scope (`PLATFORM`, `MERCHANT`, `CATEGORY`), a rate in basis points
(10000 = 100%), an optional fixed fee, a basis (`GOODS_SUBTOTAL` or
`GOODS_PLUS_DELIVERY`), and optional floor and ceiling. The most specific active
rule at order time wins. Default is 10% of goods.

The calculation lives in `packages/shared/src/commission.ts` so the merchant
console can show the same number before the order exists, and it is capped so
commission can never exceed what the seller actually earns on the order.

## The posting for a delivered cash order

Order: 60.00 goods, 15.00 delivery, 10% commission, customer pays 75.00 cash.

| Account | Direction | Amount |
| --- | --- | --- |
| `CASH_IN_TRANSIT` | DEBIT | 75.00 |
| `MERCHANT_PAYABLE` (seller) | CREDIT | 54.00 |
| `PLATFORM_REVENUE` | CREDIT | 6.00 |
| `DELIVERY_PAYABLE` | CREDIT | 15.00 |

Debits 75.00 = credits 75.00. The seller's balance projection goes up by 54.00.

If the platform funds a discount, the discount is a `DEBIT` to
`PLATFORM_REVENUE` in the same entry, so the books still balance and the seller
is not charged for the platform's promotion.

## Settlements

A settlement is a period for one merchant:

1. `GET /merchant/finance/settlements/preview?from=…&to=…` computes what the
   merchant earned from **delivered orders in the period that are not already in
   a settlement**. Nothing is written.
2. `POST /merchant/finance/settlements` creates it as `PENDING_APPROVAL` with one
   `settlement_line` per order, so every piastre can be traced to an order.
3. An admin approves and pays: `POST /admin/finance/settlements/:id/pay` posts
   `DEBIT MERCHANT_PAYABLE / CREDIT CASH_IN_TRANSIT`, marks the settlement
   `PAID`, and moves the amount from pending to settled.

The unique index `(merchantId, periodStart, periodEnd)` stops two settlements for
the same period, and `settlement_lines.orderId` stops the same order being paid
twice: the preview excludes orders that already have a line.

## Dues

"مستحقات" is the sum the platform still owes sellers: the `MERCHANT_PAYABLE`
account balances plus settlements created but not yet paid. Both are queryable:

- per seller: `GET /merchant/finance/balance` (`availableMinor`, `pendingMinor`)
- platform wide: the `ledger_accounts` rows of type `MERCHANT_PAYABLE`

## Reconciliation checks that exist today

| Check | Where |
| --- | --- |
| whole-ledger debits equal credits | `GET /admin/finance/integrity` |
| account balance equals the sum of its lines | database trigger + rebuildable |
| no order settled twice | `settlement_lines.orderId` + preview filter |
| no duplicate posting of one event | unique `(sourceType, sourceId, kind)` |

## What Phase 2 still needs

- a nightly job that recomputes every balance from the lines and alerts on drift
- refunds and partial refunds (the accounts and `REFUND_ISSUED` posting exist;
  the API route does not)
- seller payouts through a bank file or a payment provider
- VAT and withholding, which need an accountant's rules, not a guess
