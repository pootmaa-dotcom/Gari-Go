/**
 * The one pricing pipeline. The seller preview, the customer invoice and the
 * stored order all call this function, so they cannot disagree.
 *
 * Hard rule: nothing here invents a rate. A fee kind with no enabled, effective
 * rule produces no line at all and is reported as unconfigured. No defaults, no
 * plausible-looking tax percentage, no zero-with-a-guess.
 */
export type FeeKind = "PLATFORM_COMMISSION" | "SERVICE_FEE" | "PAYMENT_FEE" | "DELIVERY" | "TAX";
export type SellerType = "BUSINESS" | "INDIVIDUAL";
export type BorneBy = "CUSTOMER" | "SELLER" | "SPLIT";
export type PaymentMethodKind = "CASH_ON_DELIVERY" | "KASHIER_CARD";

export const FEE_KINDS: FeeKind[] = ["PLATFORM_COMMISSION", "SERVICE_FEE", "PAYMENT_FEE", "DELIVERY", "TAX"];

export const FEE_KIND_AR: Record<FeeKind, string> = {
  PLATFORM_COMMISSION: "عمولة المنصة",
  SERVICE_FEE: "رسوم خدمة",
  PAYMENT_FEE: "رسوم الدفع الإلكتروني",
  DELIVERY: "التوصيل",
  TAX: "ضريبة",
};

export interface FeeRuleInput {
  id: string;
  kind: FeeKind;
  /** null = any category */
  categoryId: string | null;
  /** null = any seller type */
  sellerType: SellerType | null;
  rateBps: number | null;
  fixedMinor: number | null;
  borneBy: BorneBy;
  /** for SPLIT: the share of the fee the customer pays, in basis points */
  customerShareBps: number | null;
  appliesTo: "GOODS" | "GOODS_PLUS_DELIVERY";
  isEnabled: boolean;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  labelAr: string;
}

export interface PriceBreakdownInput {
  itemsSubtotalMinor: number;
  deliveryFeeMinor: number;
  sellerType: SellerType;
  categoryId: string | null;
  paymentMethod: PaymentMethodKind;
  rules: FeeRuleInput[];
  at?: Date;
}

export interface BreakdownLine {
  kind: FeeKind;
  labelAr: string;
  ruleId: string;
  /** full amount of the line */
  amountMinor: number;
  borneBy: BorneBy;
  customerMinor: number;
  sellerMinor: number;
}

export interface PriceBreakdown {
  itemsSubtotalMinor: number;
  lines: BreakdownLine[];
  /**
   * The merchant's own delivery charge for the address. It is always shown as
   * its own row on the invoice, whether or not the platform has a delivery
   * pricing rule, because the customer is paying it either way.
   */
  deliveryLine: { labelAr: string; amountMinor: number } | null;
  /** fee kinds with no enabled rule in scope: reported, never guessed */
  unconfigured: FeeKind[];
  customerTotalMinor: number;
  sellerNetMinor: number;
  rounding: "PER_LINE_HALF_UP";
}

function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

function ruleApplies(rule: FeeRuleInput, input: PriceBreakdownInput, at: Date): boolean {
  if (!rule.isEnabled) return false;
  if (rule.effectiveFrom.getTime() > at.getTime()) return false;
  if (rule.effectiveTo && rule.effectiveTo.getTime() <= at.getTime()) return false;
  if (rule.sellerType && rule.sellerType !== input.sellerType) return false;
  if (rule.categoryId && rule.categoryId !== input.categoryId) return false;
  // The electronic payment fee exists only for electronic payments.
  if (rule.kind === "PAYMENT_FEE" && input.paymentMethod === "CASH_ON_DELIVERY") return false;
  if (rule.kind === "DELIVERY" && input.deliveryFeeMinor === 0) return false;
  return true;
}

/** Most specific rule wins: category+seller > category > seller > global. */
function specificity(rule: FeeRuleInput): number {
  return (rule.categoryId ? 2 : 0) + (rule.sellerType ? 1 : 0);
}

export function computePriceBreakdown(input: PriceBreakdownInput): PriceBreakdown {
  const at = input.at ?? new Date();
  const lines: BreakdownLine[] = [];
  const unconfigured: FeeKind[] = [];

  for (const kind of FEE_KINDS) {
    const candidates = input.rules.filter((rule) => rule.kind === kind && ruleApplies(rule, input, at));
    if (candidates.length === 0) {
      if (kind === "DELIVERY" && input.deliveryFeeMinor === 0) continue;
      if (kind === "PAYMENT_FEE" && input.paymentMethod === "CASH_ON_DELIVERY") continue;
      unconfigured.push(kind);
      continue;
    }

    const rule = candidates.sort((a, b) => specificity(b) - specificity(a))[0]!;
    const basis =
      rule.appliesTo === "GOODS_PLUS_DELIVERY"
        ? input.itemsSubtotalMinor + input.deliveryFeeMinor
        : input.itemsSubtotalMinor;

    const amount =
      kind === "DELIVERY"
        ? input.deliveryFeeMinor
        : roundHalfUp((basis * (rule.rateBps ?? 0)) / 10000) + (rule.fixedMinor ?? 0);

    if (amount <= 0) continue;

    const customerMinor =
      rule.borneBy === "CUSTOMER"
        ? amount
        : rule.borneBy === "SELLER"
          ? 0
          : roundHalfUp((amount * (rule.customerShareBps ?? 0)) / 10000);

    lines.push({
      kind,
      labelAr: rule.labelAr || FEE_KIND_AR[kind],
      ruleId: rule.id,
      amountMinor: amount,
      borneBy: rule.borneBy,
      customerMinor,
      sellerMinor: amount - customerMinor,
    });
  }

  // The delivery fee the merchant charges for the address is part of what the
  // customer pays whether or not the platform has a delivery pricing rule.
  const customerTotalMinor =
    input.itemsSubtotalMinor +
    input.deliveryFeeMinor +
    lines.reduce((sum, line) => sum + line.customerMinor, 0);

  // What the seller keeps: goods, minus the seller-borne part of every line.
  // Delivery collected from the customer is not the seller's money.
  const sellerBorne = lines.reduce((sum, line) => sum + line.sellerMinor, 0);
  const sellerNetMinor = input.itemsSubtotalMinor - sellerBorne;

  return {
    itemsSubtotalMinor: input.itemsSubtotalMinor,
    lines,
    deliveryLine:
      input.deliveryFeeMinor > 0
        ? { labelAr: "التوصيل", amountMinor: input.deliveryFeeMinor }
        : null,
    unconfigured,
    customerTotalMinor,
    sellerNetMinor,
    rounding: "PER_LINE_HALF_UP",
  };
}
