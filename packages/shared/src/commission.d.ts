import { type Minor } from "./money";
/**
 * Commission is decided at order time and frozen onto the order. Changing a
 * rule later must never rewrite history, so every order stores the rate it was
 * charged at plus the computed amount.
 */
export interface CommissionRuleSnapshot {
    /** basis points, 10000 = 100% */
    rateBps: number;
    /** fixed fee in piastres, added after the percentage */
    fixedFeeMinor: Minor;
    /** the amount the percentage is applied to */
    basis: "GOODS_SUBTOTAL" | "GOODS_PLUS_DELIVERY";
    /** never charge more than this, null = no cap */
    maxFeeMinor: Minor | null;
    /** never charge less than this, null = no floor */
    minFeeMinor: Minor | null;
}
export interface OrderMoneyInput {
    itemsSubtotalMinor: Minor;
    deliveryFeeMinor: Minor;
    customerDiscountMinor: Minor;
    merchantDiscountMinor: Minor;
}
export interface OrderTotals {
    itemsSubtotalMinor: Minor;
    deliveryFeeMinor: Minor;
    discountMinor: Minor;
    customerTotalMinor: Minor;
    merchantNetMinor: Minor;
}
/**
 * The customer pays items + delivery - discount.
 * The merchant is paid items - merchant-funded discount - commission.
 * Delivery fee belongs to the platform/courier, never to the merchant.
 */
export declare function computeOrderTotals(input: OrderMoneyInput): OrderTotals;
export interface CommissionResult {
    basisMinor: Minor;
    rateBps: number;
    commissionMinor: Minor;
}
export declare function computeCommission(rule: CommissionRuleSnapshot, totals: Pick<OrderTotals, "itemsSubtotalMinor" | "merchantNetMinor" | "deliveryFeeMinor">): CommissionResult;
/** The platform's default rule until a merchant gets its own. */
export declare const DEFAULT_COMMISSION_RULE: CommissionRuleSnapshot;
//# sourceMappingURL=commission.d.ts.map