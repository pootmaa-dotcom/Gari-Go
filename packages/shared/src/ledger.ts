import { assertMinor, type Minor } from "./money";
import { EntryDirection, type LedgerAccountType } from "./enums";

/**
 * Double-entry bookkeeping.
 *
 * Every money movement is one JournalEntry with two or more LedgerLines, and
 * the lines must balance: sum(debits) === sum(credits). Journal entries and
 * lines are append-only; a mistake is corrected with a reversing entry, never
 * with an UPDATE. Postgres triggers enforce that (see
 * packages/db/migrations/*_ledger_immutability).
 *
 * Account signs follow accounting convention, from the platform's books:
 *   DEBIT  increases an asset or reduces a liability
 *   CREDIT increases a liability or reduces an asset
 * A merchant's payable balance is a liability of the platform, so it grows with
 * CREDIT and shrinks with DEBIT.
 */

export interface LedgerLineInput {
  accountType: LedgerAccountType;
  /** merchant / driver the account belongs to; null for platform accounts */
  merchantId?: string | null;
  driverId?: string | null;
  direction: EntryDirection;
  amountMinor: Minor;
}

export interface JournalEntryInput {
  /** business event that caused it, e.g. ORDER_DELIVERED */
  kind: JournalKind;
  /** id of the source aggregate (order id, settlement id, refund id) */
  sourceType: string;
  sourceId: string;
  /** human readable, shown in the merchant console */
  memo: string;
  occurredAt: Date;
  lines: LedgerLineInput[];
}

export const JournalKind = {
  ORDER_PLACED: "ORDER_PLACED",
  ORDER_DELIVERED_COD: "ORDER_DELIVERED_COD",
  ORDER_DELIVERED_PREPAID: "ORDER_DELIVERED_PREPAID",
  ORDER_CANCELLED: "ORDER_CANCELLED",
  REFUND_ISSUED: "REFUND_ISSUED",
  SETTLEMENT_APPROVED: "SETTLEMENT_APPROVED",
  SETTLEMENT_PAID: "SETTLEMENT_PAID",
  SETTLEMENT_REVERSED: "SETTLEMENT_REVERSED",
  ADJUSTMENT: "ADJUSTMENT",
} as const;
export type JournalKind = (typeof JournalKind)[keyof typeof JournalKind];

export class UnbalancedEntryError extends Error {
  constructor(debits: Minor, credits: Minor) {
    super(`journal entry does not balance: debits ${debits} != credits ${credits}`);
    this.name = "UnbalancedEntryError";
  }
}

export function assertBalanced(lines: readonly LedgerLineInput[]): void {
  if (lines.length < 2) throw new Error("a journal entry needs at least two lines");
  let debits = 0;
  let credits = 0;
  for (const line of lines) {
    const amount = assertMinor(line.amountMinor, "line amount");
    if (amount <= 0) throw new Error("ledger line amounts must be positive; use direction");
    if (line.direction === EntryDirection.DEBIT) debits += amount;
    else credits += amount;
  }
  if (debits !== credits) throw new UnbalancedEntryError(debits, credits);
}

/** Signed effect of a line on an account: credit positive, debit negative. */
export function signedAmount(line: Pick<LedgerLineInput, "direction" | "amountMinor">): number {
  return line.direction === EntryDirection.CREDIT ? line.amountMinor : -line.amountMinor;
}

export function balanceOf(lines: readonly Pick<LedgerLineInput, "direction" | "amountMinor">[]): Minor {
  return lines.reduce((acc, l) => acc + signedAmount(l), 0);
}

/**
 * Cash on delivery, order delivered. The courier collected cash from the
 * customer; the platform owes the merchant and keeps its commission.
 *
 *   DEBIT  CASH_IN_TRANSIT        orderTotal   (cash the courier holds)
 *   CREDIT MERCHANT_PAYABLE       merchantNet  (what the merchant earned)
 *   CREDIT PLATFORM_REVENUE       commission   (platform's cut)
 *   CREDIT DELIVERY_PAYABLE       deliveryFee  (courier's share)
 *   CREDIT PLATFORM_REVENUE       discountBorneByPlatform (if any)
 */
export function postCodDelivery(input: {
  merchantId: string;
  orderId: string;
  customerTotalMinor: Minor;
  merchantNetMinor: Minor;
  commissionMinor: Minor;
  deliveryFeeMinor: Minor;
  occurredAt: Date;
}): JournalEntryInput {
  const { customerTotalMinor, merchantNetMinor, commissionMinor, deliveryFeeMinor } = input;
  const platformDiscountSupport =
    customerTotalMinor - merchantNetMinor - commissionMinor - deliveryFeeMinor;

  // A zero line is not a fact. With no commission rule configured the platform
  // charges nothing, and a zero-amount revenue line would both break the
  // ledger's positive-amount rule and imply a rate that does not exist.
  const lines: LedgerLineInput[] = (
    [
      { accountType: "CASH_IN_TRANSIT", direction: "DEBIT", amountMinor: customerTotalMinor },
      { accountType: "MERCHANT_PAYABLE", merchantId: input.merchantId, direction: "CREDIT", amountMinor: merchantNetMinor },
      { accountType: "PLATFORM_REVENUE", direction: "CREDIT", amountMinor: commissionMinor },
      { accountType: "DELIVERY_PAYABLE", direction: "CREDIT", amountMinor: deliveryFeeMinor },
    ] as LedgerLineInput[]
  ).filter((line) => line.amountMinor > 0);
  if (platformDiscountSupport > 0) {
    lines.push({
      accountType: "PLATFORM_REVENUE",
      direction: "DEBIT",
      amountMinor: platformDiscountSupport,
    });
  } else if (platformDiscountSupport < 0) {
    // The merchant-funded discount already reduced merchantNet; anything left
    // over means we over-credited, which is a bug worth failing loudly on.
    throw new Error(`order ${input.orderId} does not reconcile: ${platformDiscountSupport}`);
  }

  assertBalanced(lines);
  return {
    kind: "ORDER_DELIVERED_COD",
    sourceType: "order",
    sourceId: input.orderId,
    memo: "Cash on delivery collected",
    occurredAt: input.occurredAt,
    lines,
  };
}

/**
 * Settlement paid: the platform moves the merchant's payable balance out to
 * the bank, and the cash in transit clears.
 */
export function postSettlementPaid(input: {
  merchantId: string;
  settlementId: string;
  amountMinor: Minor;
  occurredAt: Date;
}): JournalEntryInput {
  const lines: LedgerLineInput[] = [
    { accountType: "MERCHANT_PAYABLE", merchantId: input.merchantId, direction: "DEBIT", amountMinor: input.amountMinor },
    { accountType: "CASH_IN_TRANSIT", direction: "CREDIT", amountMinor: input.amountMinor },
  ];
  assertBalanced(lines);
  return {
    kind: "SETTLEMENT_PAID",
    sourceType: "settlement",
    sourceId: input.settlementId,
    memo: "Settlement paid to merchant",
    occurredAt: input.occurredAt,
    lines,
  };
}

/**
 * A refund is a new entry that reverses the order's money in the same
 * proportions it was booked, priced from the order's own snapshot. The original
 * delivery entry is never edited.
 *
 * Money leaves the platform's collected cash and comes back out of the three
 * places it went: the merchant's payable, platform revenue (the commission it
 * took), and delivery payable.
 */
export function postRefund(input: {
  merchantId: string;
  orderId: string;
  refundId: string;
  merchantShareMinor: Minor;
  commissionShareMinor: Minor;
  deliveryShareMinor: Minor;
  occurredAt: Date;
}): JournalEntryInput {
  const total = input.merchantShareMinor + input.commissionShareMinor + input.deliveryShareMinor;
  if (total <= 0) throw new Error("a refund must move a positive amount");

  const lines: LedgerLineInput[] = (
    [
      { accountType: "MERCHANT_PAYABLE", merchantId: input.merchantId, direction: "DEBIT", amountMinor: input.merchantShareMinor },
      { accountType: "PLATFORM_REVENUE", direction: "DEBIT", amountMinor: input.commissionShareMinor },
      { accountType: "DELIVERY_PAYABLE", direction: "DEBIT", amountMinor: input.deliveryShareMinor },
      { accountType: "CASH_IN_TRANSIT", direction: "CREDIT", amountMinor: total },
    ] as LedgerLineInput[]
  ).filter((line) => line.amountMinor > 0);

  assertBalanced(lines);
  return {
    kind: "REFUND_ISSUED",
    sourceType: "refund",
    sourceId: input.refundId,
    memo: "Refund issued to customer",
    occurredAt: input.occurredAt,
    lines,
  };
}

/**
 * How a refund splits, taken from the order that was priced: the same
 * proportions the money was booked in. Never from today's rules.
 */
export function refundShares(input: {
  refundMinor: Minor;
  orderTotalMinor: Minor;
  merchantNetMinor: Minor;
  commissionMinor: Minor;
  deliveryFeeMinor: Minor;
}): { merchantShareMinor: Minor; commissionShareMinor: Minor; deliveryShareMinor: Minor } {
  const { refundMinor, orderTotalMinor } = input;
  if (orderTotalMinor <= 0) throw new Error("order total must be positive to refund");
  if (refundMinor > orderTotalMinor) throw new Error("refund exceeds what was collected");
  const part = (share: Minor) => Math.round((refundMinor * share) / orderTotalMinor);
  const merchantShareMinor = part(input.merchantNetMinor);
  const commissionShareMinor = part(input.commissionMinor);
  const deliveryShareMinor = refundMinor - merchantShareMinor - commissionShareMinor;
  return { merchantShareMinor, commissionShareMinor, deliveryShareMinor };
}

