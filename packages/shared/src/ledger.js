"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UnbalancedEntryError = exports.JournalKind = void 0;
exports.assertBalanced = assertBalanced;
exports.signedAmount = signedAmount;
exports.balanceOf = balanceOf;
exports.postCodDelivery = postCodDelivery;
exports.postSettlementPaid = postSettlementPaid;
exports.postRefund = postRefund;
const money_1 = require("./money");
const enums_1 = require("./enums");
exports.JournalKind = {
    ORDER_PLACED: "ORDER_PLACED",
    ORDER_DELIVERED_COD: "ORDER_DELIVERED_COD",
    ORDER_DELIVERED_PREPAID: "ORDER_DELIVERED_PREPAID",
    ORDER_CANCELLED: "ORDER_CANCELLED",
    REFUND_ISSUED: "REFUND_ISSUED",
    SETTLEMENT_APPROVED: "SETTLEMENT_APPROVED",
    SETTLEMENT_PAID: "SETTLEMENT_PAID",
    SETTLEMENT_REVERSED: "SETTLEMENT_REVERSED",
    ADJUSTMENT: "ADJUSTMENT",
};
class UnbalancedEntryError extends Error {
    constructor(debits, credits) {
        super(`journal entry does not balance: debits ${debits} != credits ${credits}`);
        this.name = "UnbalancedEntryError";
    }
}
exports.UnbalancedEntryError = UnbalancedEntryError;
function assertBalanced(lines) {
    if (lines.length < 2)
        throw new Error("a journal entry needs at least two lines");
    let debits = 0;
    let credits = 0;
    for (const line of lines) {
        const amount = (0, money_1.assertMinor)(line.amountMinor, "line amount");
        if (amount <= 0)
            throw new Error("ledger line amounts must be positive; use direction");
        if (line.direction === enums_1.EntryDirection.DEBIT)
            debits += amount;
        else
            credits += amount;
    }
    if (debits !== credits)
        throw new UnbalancedEntryError(debits, credits);
}
/** Signed effect of a line on an account: credit positive, debit negative. */
function signedAmount(line) {
    return line.direction === enums_1.EntryDirection.CREDIT ? line.amountMinor : -line.amountMinor;
}
function balanceOf(lines) {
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
function postCodDelivery(input) {
    const { customerTotalMinor, merchantNetMinor, commissionMinor, deliveryFeeMinor } = input;
    const platformDiscountSupport = customerTotalMinor - merchantNetMinor - commissionMinor - deliveryFeeMinor;
    const lines = [
        { accountType: "CASH_IN_TRANSIT", direction: "DEBIT", amountMinor: customerTotalMinor },
        { accountType: "MERCHANT_PAYABLE", merchantId: input.merchantId, direction: "CREDIT", amountMinor: merchantNetMinor },
        { accountType: "PLATFORM_REVENUE", direction: "CREDIT", amountMinor: commissionMinor },
        { accountType: "DELIVERY_PAYABLE", direction: "CREDIT", amountMinor: deliveryFeeMinor },
    ];
    if (platformDiscountSupport > 0) {
        lines.push({
            accountType: "PLATFORM_REVENUE",
            direction: "DEBIT",
            amountMinor: platformDiscountSupport,
        });
    }
    else if (platformDiscountSupport < 0) {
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
function postSettlementPaid(input) {
    const lines = [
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
function postRefund(input) {
    const lines = [
        { accountType: "CUSTOMER_REFUND_CLEARING", direction: "DEBIT", amountMinor: input.amountMinor },
        { accountType: "MERCHANT_PAYABLE", merchantId: input.merchantId, direction: "DEBIT", amountMinor: input.amountMinor },
    ];
    assertBalanced(lines);
    return {
        kind: "REFUND_ISSUED",
        sourceType: "order",
        sourceId: input.orderId,
        memo: "Refund issued to customer",
        occurredAt: input.occurredAt,
        lines,
    };
}
//# sourceMappingURL=ledger.js.map