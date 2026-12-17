import { type Minor } from "./money";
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
export declare const JournalKind: {
    readonly ORDER_PLACED: "ORDER_PLACED";
    readonly ORDER_DELIVERED_COD: "ORDER_DELIVERED_COD";
    readonly ORDER_DELIVERED_PREPAID: "ORDER_DELIVERED_PREPAID";
    readonly ORDER_CANCELLED: "ORDER_CANCELLED";
    readonly REFUND_ISSUED: "REFUND_ISSUED";
    readonly SETTLEMENT_APPROVED: "SETTLEMENT_APPROVED";
    readonly SETTLEMENT_PAID: "SETTLEMENT_PAID";
    readonly SETTLEMENT_REVERSED: "SETTLEMENT_REVERSED";
    readonly ADJUSTMENT: "ADJUSTMENT";
};
export type JournalKind = (typeof JournalKind)[keyof typeof JournalKind];
export declare class UnbalancedEntryError extends Error {
    constructor(debits: Minor, credits: Minor);
}
export declare function assertBalanced(lines: readonly LedgerLineInput[]): void;
/** Signed effect of a line on an account: credit positive, debit negative. */
export declare function signedAmount(line: Pick<LedgerLineInput, "direction" | "amountMinor">): number;
export declare function balanceOf(lines: readonly Pick<LedgerLineInput, "direction" | "amountMinor">[]): Minor;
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
export declare function postCodDelivery(input: {
    merchantId: string;
    orderId: string;
    customerTotalMinor: Minor;
    merchantNetMinor: Minor;
    commissionMinor: Minor;
    deliveryFeeMinor: Minor;
    occurredAt: Date;
}): JournalEntryInput;
/**
 * Settlement paid: the platform moves the merchant's payable balance out to
 * the bank, and the cash in transit clears.
 */
export declare function postSettlementPaid(input: {
    merchantId: string;
    settlementId: string;
    amountMinor: Minor;
    occurredAt: Date;
}): JournalEntryInput;
export declare function postRefund(input: {
    merchantId: string;
    orderId: string;
    amountMinor: Minor;
    occurredAt: Date;
}): JournalEntryInput;
//# sourceMappingURL=ledger.d.ts.map