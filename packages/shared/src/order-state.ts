import { OrderStatus } from "./enums";

/**
 * Order state machine. Illegal transitions are rejected in the API and the
 * same table is used by the merchant console to decide which buttons to show.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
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

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`illegal order transition ${from} -> ${to}`);
  }
}

export function isTerminal(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function isCancelled(status: OrderStatus): boolean {
  return status.startsWith("CANCELLED");
}
