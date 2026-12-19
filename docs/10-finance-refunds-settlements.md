# Refunds and seller settlement of dues

Both are first-class in the finance design, not a later add-on. This is the
design; the code is not written yet. Status is tracked in PHASE-STATUS.md.

## The rule everything follows

The ledger is append-only. Nothing is edited or deleted to fix a mistake, and
no refund is applied by reducing a past entry. Every change of state is a new
balanced journal entry that reverses or offsets the old one. An auditor can
replay the whole history and land on today's balances.

## Refunds

A refund is a new entry against the order that was paid, never a mutation of
it. Three cases, and they differ in who has the money:

| Case | Cash in transit | Merchant payable | Platform revenue |
| --- | --- | --- | --- |
| Refund before delivery, cash on delivery | nothing collected, so no entry | nothing owed, no entry | nothing booked |
| Refund after delivery, cash on delivery | cash leaves the courier's float: credit CASH_IN_TRANSIT | debit MERCHANT_PAYABLE for the merchant's share | debit PLATFORM_REVENUE for the commission share |
| Refund of a card payment | credit the gateway clearing account | as above | as above |

Rules that fall out of this and must hold in code:

- A refund can never exceed what was collected on that order.
- A partial refund splits in the same proportion the original lines were borne,
  and the commission share reverses with it. The platform does not keep
  commission on money it gave back.
- The reversal is priced from the order's `pricingSnapshot`, not from today's
  rules, so a rate change between sale and refund cannot change what is
  refunded.
- If a settlement has already paid the merchant for that order, the refund
  creates a negative balance the next settlement absorbs rather than trying to
  claw money back from the merchant's bank.

## Seller settlement of dues

A settlement is the platform paying a merchant the money it holds for them.

1. Preview: every delivered, unsettled order in a period, summed. Commission and
   seller-borne fees are already deducted, so the figure is what the merchant is
   owed, not a gross total.
2. The merchant requests or the owner initiates. A settlement row is created as
   PENDING_APPROVAL with its lines frozen; recomputing later cannot change it.
3. Approval posts one balanced entry: debit MERCHANT_PAYABLE, credit the payout
   clearing account. The merchant's payable balance drops; the cash position
   moves; no revenue is touched, because revenue was booked at delivery.
4. Marking it paid attaches the bank reference. Until then it sits in the
   clearing account, which is how the books show money that left the platform
   but has not landed.

Rules:

- One settlement per merchant per period; overlapping periods are refused.
- A settlement cannot include an order that is not DELIVERED, or one already in
  another settlement.
- Refunded orders drop out of any later preview; refunds after settlement
  become a negative balance, never a silent adjustment to a paid settlement.
- Every settlement carries the operator who approved it, from the verified
  token, into the audit trail.

## What the tests will have to prove

- debits equal credits after any mix of delivery, refund and settlement
- no refund ever exceeds what was collected
- the sum of merchant payables equals delivered-but-unsettled orders minus
  refunds, at every point in the history
- replaying the ledger from zero reproduces today's balances exactly
