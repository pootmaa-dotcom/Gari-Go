/**
 * Domain enums, duplicated from the Prisma schema on purpose: the web and
 * mobile apps must not import the database client. A test in packages/db keeps
 * these in sync with prisma/schema.prisma.
 */
export const MerchantStatus = {
  DRAFT: "DRAFT",
  PENDING_REVIEW: "PENDING_REVIEW",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  CLOSED: "CLOSED",
} as const;
export type MerchantStatus = (typeof MerchantStatus)[keyof typeof MerchantStatus];

export const MerchantRole = {
  OWNER: "OWNER",
  MANAGER: "MANAGER",
  STAFF: "STAFF",
  FINANCE: "FINANCE",
} as const;
export type MerchantRole = (typeof MerchantRole)[keyof typeof MerchantRole];

export const UserRole = {
  CUSTOMER: "CUSTOMER",
  MERCHANT_USER: "MERCHANT_USER",
  DRIVER: "DRIVER",
  ADMIN: "ADMIN",
  SUPPORT: "SUPPORT",
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const OrderStatus = {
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
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentMethod = {
  CASH_ON_DELIVERY: "CASH_ON_DELIVERY",
  KASHIER_CARD: "KASHIER_CARD",
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const PaymentStatus = {
  PENDING: "PENDING",
  AUTHORIZED: "AUTHORIZED",
  PAID: "PAID",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const LedgerAccountType = {
  MERCHANT_PAYABLE: "MERCHANT_PAYABLE",
  PLATFORM_REVENUE: "PLATFORM_REVENUE",
  PLATFORM_FEE_TAX: "PLATFORM_FEE_TAX",
  DELIVERY_PAYABLE: "DELIVERY_PAYABLE",
  CUSTOMER_REFUND_CLEARING: "CUSTOMER_REFUND_CLEARING",
  CASH_IN_TRANSIT: "CASH_IN_TRANSIT",
  MERCHANT_RECEIVABLE: "MERCHANT_RECEIVABLE",
} as const;
export type LedgerAccountType = (typeof LedgerAccountType)[keyof typeof LedgerAccountType];

export const EntryDirection = { DEBIT: "DEBIT", CREDIT: "CREDIT" } as const;
export type EntryDirection = (typeof EntryDirection)[keyof typeof EntryDirection];

export const SettlementStatus = {
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  PAID: "PAID",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
} as const;
export type SettlementStatus = (typeof SettlementStatus)[keyof typeof SettlementStatus];

export const WebhookProcessingStatus = {
  RECEIVED: "RECEIVED",
  VERIFIED: "VERIFIED",
  PROCESSED: "PROCESSED",
  DUPLICATE: "DUPLICATE",
  REJECTED: "REJECTED",
  FAILED: "FAILED",
} as const;
export type WebhookProcessingStatus =
  (typeof WebhookProcessingStatus)[keyof typeof WebhookProcessingStatus];
