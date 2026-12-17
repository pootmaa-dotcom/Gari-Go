/**
 * Domain enums, duplicated from the Prisma schema on purpose: the web and
 * mobile apps must not import the database client. A test in packages/db keeps
 * these in sync with prisma/schema.prisma.
 */
export declare const MerchantStatus: {
    readonly DRAFT: "DRAFT";
    readonly PENDING_REVIEW: "PENDING_REVIEW";
    readonly ACTIVE: "ACTIVE";
    readonly SUSPENDED: "SUSPENDED";
    readonly CLOSED: "CLOSED";
};
export type MerchantStatus = (typeof MerchantStatus)[keyof typeof MerchantStatus];
export declare const MerchantRole: {
    readonly OWNER: "OWNER";
    readonly MANAGER: "MANAGER";
    readonly STAFF: "STAFF";
    readonly FINANCE: "FINANCE";
};
export type MerchantRole = (typeof MerchantRole)[keyof typeof MerchantRole];
export declare const UserRole: {
    readonly CUSTOMER: "CUSTOMER";
    readonly MERCHANT_USER: "MERCHANT_USER";
    readonly DRIVER: "DRIVER";
    readonly ADMIN: "ADMIN";
    readonly SUPPORT: "SUPPORT";
};
export type UserRole = (typeof UserRole)[keyof typeof UserRole];
export declare const OrderStatus: {
    readonly DRAFT: "DRAFT";
    readonly AWAITING_MERCHANT: "AWAITING_MERCHANT";
    readonly CONFIRMED: "CONFIRMED";
    readonly PREPARING: "PREPARING";
    readonly READY_FOR_PICKUP: "READY_FOR_PICKUP";
    readonly OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY";
    readonly DELIVERED: "DELIVERED";
    readonly CANCELLED_BY_CUSTOMER: "CANCELLED_BY_CUSTOMER";
    readonly CANCELLED_BY_MERCHANT: "CANCELLED_BY_MERCHANT";
    readonly CANCELLED_BY_PLATFORM: "CANCELLED_BY_PLATFORM";
    readonly REFUNDED: "REFUNDED";
};
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];
export declare const PaymentMethod: {
    readonly CASH_ON_DELIVERY: "CASH_ON_DELIVERY";
    readonly KASHIER_CARD: "KASHIER_CARD";
};
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];
export declare const PaymentStatus: {
    readonly PENDING: "PENDING";
    readonly AUTHORIZED: "AUTHORIZED";
    readonly PAID: "PAID";
    readonly FAILED: "FAILED";
    readonly CANCELLED: "CANCELLED";
    readonly REFUNDED: "REFUNDED";
    readonly PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED";
};
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];
export declare const LedgerAccountType: {
    readonly MERCHANT_PAYABLE: "MERCHANT_PAYABLE";
    readonly PLATFORM_REVENUE: "PLATFORM_REVENUE";
    readonly PLATFORM_FEE_TAX: "PLATFORM_FEE_TAX";
    readonly DELIVERY_PAYABLE: "DELIVERY_PAYABLE";
    readonly CUSTOMER_REFUND_CLEARING: "CUSTOMER_REFUND_CLEARING";
    readonly CASH_IN_TRANSIT: "CASH_IN_TRANSIT";
    readonly MERCHANT_RECEIVABLE: "MERCHANT_RECEIVABLE";
};
export type LedgerAccountType = (typeof LedgerAccountType)[keyof typeof LedgerAccountType];
export declare const EntryDirection: {
    readonly DEBIT: "DEBIT";
    readonly CREDIT: "CREDIT";
};
export type EntryDirection = (typeof EntryDirection)[keyof typeof EntryDirection];
export declare const SettlementStatus: {
    readonly DRAFT: "DRAFT";
    readonly PENDING_APPROVAL: "PENDING_APPROVAL";
    readonly APPROVED: "APPROVED";
    readonly PAID: "PAID";
    readonly FAILED: "FAILED";
    readonly CANCELLED: "CANCELLED";
};
export type SettlementStatus = (typeof SettlementStatus)[keyof typeof SettlementStatus];
export declare const WebhookProcessingStatus: {
    readonly RECEIVED: "RECEIVED";
    readonly VERIFIED: "VERIFIED";
    readonly PROCESSED: "PROCESSED";
    readonly DUPLICATE: "DUPLICATE";
    readonly REJECTED: "REJECTED";
    readonly FAILED: "FAILED";
};
export type WebhookProcessingStatus = (typeof WebhookProcessingStatus)[keyof typeof WebhookProcessingStatus];
//# sourceMappingURL=enums.d.ts.map