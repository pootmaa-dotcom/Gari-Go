"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canTransition = canTransition;
exports.assertTransition = assertTransition;
exports.isTerminal = isTerminal;
exports.isCancelled = isCancelled;
/**
 * Order state machine. Illegal transitions are rejected in the API and the
 * same table is used by the merchant console to decide which buttons to show.
 */
const TRANSITIONS = {
    DRAFT: ["AWAITING_MERCHANT", "CANCELLED_BY_CUSTOMER"],
    AWAITING_MERCHANT: ["CONFIRMED", "CANCELLED_BY_MERCHANT", "CANCELLED_BY_CUSTOMER", "CANCELLED_BY_PLATFORM"],
    CONFIRMED: ["PREPARING", "CANCELLED_BY_MERCHANT", "CANCELLED_BY_PLATFORM"],
    PREPARING: ["READY_FOR_PICKUP", "CANCELLED_BY_MERCHANT", "CANCELLED_BY_PLATFORM"],
    READY_FOR_PICKUP: ["OUT_FOR_DELIVERY", "CANCELLED_BY_PLATFORM"],
    OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED_BY_PLATFORM"],
    DELIVERED: ["REFUNDED"],
    CANCELLED_BY_CUSTOMER: [],
    CANCELLED_BY_MERCHANT: [],
    CANCELLED_BY_PLATFORM: [],
    REFUNDED: [],
};
function canTransition(from, to) {
    return TRANSITIONS[from].includes(to);
}
function assertTransition(from, to) {
    if (!canTransition(from, to)) {
        throw new Error(`illegal order transition ${from} -> ${to}`);
    }
}
function isTerminal(status) {
    return TRANSITIONS[status].length === 0;
}
function isCancelled(status) {
    return status.startsWith("CANCELLED");
}
//# sourceMappingURL=order-state.js.map