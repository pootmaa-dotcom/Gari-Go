"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookProcessingStatus = exports.SettlementStatus = exports.EntryDirection = exports.LedgerAccountType = exports.PaymentStatus = exports.PaymentMethod = exports.OrderStatus = exports.UserRole = exports.MerchantRole = exports.MerchantStatus = void 0;
/**
 * Domain enums, duplicated from the Prisma schema on purpose: the web and
 * mobile apps must not import the database client. A test in packages/db keeps
 * these in sync with prisma/schema.prisma.
 */
exports.MerchantStatus = {
    DRAFT: "DRAFT",
    PENDING_REVIEW: "PENDING_REVIEW",
    ACTIVE: "ACTIVE",
    SUSPENDED: "SUSPENDED",
    CLOSED: "CLOSED",
};
exports.MerchantRole = {
    OWNER: "OWNER",
    MANAGER: "MANAGER",
    STAFF: "STAFF",
    FINANCE: "FINANCE",
};
exports.UserRole = {
    CUSTOMER: "CUSTOMER",
    MERCHANT_USER: "MERCHANT_USER",
    DRIVER: "DRIVER",
    ADMIN: "ADMIN",
    SUPPORT: "SUPPORT",
};
exports.OrderStatus = {
    DRAFT: "DRAFT",
    AWAITING_MERCHANT: "AWAITING_MERCHANT",
    CONFIRMED: "CONFIRMED",
    PREPARING: "PREPARING",
    READY_FOR_PICKUP: "READY_FOR_PICKUP",
    OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
    DELIVERED: "DELIVERED",
    CANCELLED_BY_CUSTOMER: "CANCELLED_BY_CUSTOMER",
    CANCELLED_BY_MERCHANT: "CANCELLED_BY_MERCHANT",
    CANCELLED_BY_PLATFORM: "CANCELLED_BY_PLATFORM",
    REFUNDED: "REFUNDED",
};
exports.PaymentMethod = {
    CASH_ON_DELIVERY: "CASH_ON_DELIVERY",
    KASHIER_CARD: "KASHIER_CARD",
};
exports.PaymentStatus = {
    PENDING: "PENDING",
    AUTHORIZED: "AUTHORIZED",
    PAID: "PAID",
    FAILED: "FAILED",
    CANCELLED: "CANCELLED",
    REFUNDED: "REFUNDED",
    PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
};
exports.LedgerAccountType = {
    MERCHANT_PAYABLE: "MERCHANT_PAYABLE",
    PLATFORM_REVENUE: "PLATFORM_REVENUE",
    PLATFORM_FEE_TAX: "PLATFORM_FEE_TAX",
    DELIVERY_PAYABLE: "DELIVERY_PAYABLE",
    CUSTOMER_REFUND_CLEARING: "CUSTOMER_REFUND_CLEARING",
    CASH_IN_TRANSIT: "CASH_IN_TRANSIT",
    MERCHANT_RECEIVABLE: "MERCHANT_RECEIVABLE",
};
exports.EntryDirection = { DEBIT: "DEBIT", CREDIT: "CREDIT" };
exports.SettlementStatus = {
    DRAFT: "DRAFT",
    PENDING_APPROVAL: "PENDING_APPROVAL",
    APPROVED: "APPROVED",
    PAID: "PAID",
    FAILED: "FAILED",
    CANCELLED: "CANCELLED",
};
exports.WebhookProcessingStatus = {
    RECEIVED: "RECEIVED",
    VERIFIED: "VERIFIED",
    PROCESSED: "PROCESSED",
    DUPLICATE: "DUPLICATE",
    REJECTED: "REJECTED",
    FAILED: "FAILED",
};
//# sourceMappingURL=enums.js.map