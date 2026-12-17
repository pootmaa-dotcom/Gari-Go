"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_COMMISSION_RULE = void 0;
exports.computeOrderTotals = computeOrderTotals;
exports.computeCommission = computeCommission;
const money_1 = require("./money");
/**
 * The customer pays items + delivery - discount.
 * The merchant is paid items - merchant-funded discount - commission.
 * Delivery fee belongs to the platform/courier, never to the merchant.
 */
function computeOrderTotals(input) {
    const items = (0, money_1.assertMinor)(input.itemsSubtotalMinor, "itemsSubtotal");
    const delivery = (0, money_1.assertMinor)(input.deliveryFeeMinor, "deliveryFee");
    const customerDiscount = (0, money_1.assertMinor)(input.customerDiscountMinor, "customerDiscount");
    const merchantDiscount = (0, money_1.assertMinor)(input.merchantDiscountMinor, "merchantDiscount");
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
function computeCommission(rule, totals) {
    const basisMinor = rule.basis === "GOODS_PLUS_DELIVERY"
        ? totals.merchantNetMinor + totals.deliveryFeeMinor
        : totals.merchantNetMinor;
    let commission = (0, money_1.applyBps)(basisMinor, rule.rateBps) + (0, money_1.assertMinor)(rule.fixedFeeMinor, "fixedFee");
    if (rule.minFeeMinor !== null && commission < rule.minFeeMinor)
        commission = rule.minFeeMinor;
    if (rule.maxFeeMinor !== null && commission > rule.maxFeeMinor)
        commission = rule.maxFeeMinor;
    // Commission can never exceed what the merchant actually earns on the order.
    if (commission > totals.merchantNetMinor)
        commission = totals.merchantNetMinor;
    if (commission < 0)
        commission = 0;
    return { basisMinor, rateBps: rule.rateBps, commissionMinor: commission };
}
/** The platform's default rule until a merchant gets its own. */
exports.DEFAULT_COMMISSION_RULE = {
    rateBps: 1000, // 10%
    fixedFeeMinor: 0,
    basis: "GOODS_SUBTOTAL",
    maxFeeMinor: null,
    minFeeMinor: null,
};
//# sourceMappingURL=commission.js.map