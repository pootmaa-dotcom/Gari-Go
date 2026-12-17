import { applyBps, assertMinor, type Minor } from "./money";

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
export function computeOrderTotals(input: OrderMoneyInput): OrderTotals {
  const items = assertMinor(input.itemsSubtotalMinor, "itemsSubtotal");
  const delivery = assertMinor(input.deliveryFeeMinor, "deliveryFee");
  const customerDiscount = assertMinor(input.customerDiscountMinor, "customerDiscount");
  const merchantDiscount = assertMinor(input.merchantDiscountMinor, "merchantDiscount");

  if (customerDiscount > items + delivery) {
    throw new Error("discount cannot exceed the order total");
  }
  if (merchantDiscount > items) {
    throw new Error("merchant-funded discount cannot exceed the items subtotal");
  }

  return {
    itemsSubtotalMinor: items,
    deliveryFeeMinor: delivery,
    discountMinor: customerDiscount + merchantDiscount,
    customerTotalMinor: items + delivery - customerDiscount,
    merchantNetMinor: items - merchantDiscount,
  };
}

export interface CommissionResult {
  basisMinor: Minor;
  rateBps: number;
  commissionMinor: Minor;
}

export function computeCommission(
  rule: CommissionRuleSnapshot,
  totals: Pick<OrderTotals, "itemsSubtotalMinor" | "merchantNetMinor" | "deliveryFeeMinor">,
): CommissionResult {
  const basisMinor =
    rule.basis === "GOODS_PLUS_DELIVERY"
      ? totals.merchantNetMinor + totals.deliveryFeeMinor
      : totals.merchantNetMinor;

  let commission = applyBps(basisMinor, rule.rateBps) + assertMinor(rule.fixedFeeMinor, "fixedFee");

  if (rule.minFeeMinor !== null && commission < rule.minFeeMinor) commission = rule.minFeeMinor;
  if (rule.maxFeeMinor !== null && commission > rule.maxFeeMinor) commission = rule.maxFeeMinor;

  // Commission can never exceed what the merchant actually earns on the order.
  if (commission > totals.merchantNetMinor) commission = totals.merchantNetMinor;
  if (commission < 0) commission = 0;

  return { basisMinor, rateBps: rule.rateBps, commissionMinor: commission };
}

/** The platform's default rule until a merchant gets its own. */
// There is deliberately no default commission rule. A missing rule means the
// platform charges nothing until the owner enters a real rate; a fallback
// percentage would be an invented price.
