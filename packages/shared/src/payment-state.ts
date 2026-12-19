/**
 * Payment state, and the only moves it is allowed to make.
 *
 * The rule behind the table: money that has been captured can be given back,
 * and nothing that has been given back can quietly become captured again. That
 * is why REFUNDED and PARTIALLY_REFUNDED are terminal: a late or replayed
 * gateway callback must never turn a refunded order back into a paid one.
 *
 * FAILED is not terminal on purpose. A card attempt can fail and the customer
 * can try again on the same order, which arrives as a second event.
 */
export type PaymentState =
  | "PENDING"
  | "AUTHORIZED"
  | "PAID"
  | "FAILED"
  | "CANCELLED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

const NEXT: Record<PaymentState, PaymentState[]> = {
  PENDING: ["AUTHORIZED", "PAID", "FAILED", "CANCELLED"],
  AUTHORIZED: ["PAID", "FAILED", "CANCELLED"],
  PAID: ["REFUNDED", "PARTIALLY_REFUNDED"],
  FAILED: ["PENDING", "AUTHORIZED", "PAID", "CANCELLED"],
  CANCELLED: [],
  REFUNDED: [],
  PARTIALLY_REFUNDED: ["REFUNDED"],
};

/** True when the move is allowed, including the no-op of a state to itself. */
export function canMovePayment(from: PaymentState, to: PaymentState): boolean {
  if (from === to) return true;
  return NEXT[from]?.includes(to) ?? false;
}

/** Terminal states accept no new gateway event at all. */
export function isFinalPaymentState(state: PaymentState): boolean {
  return state === "CANCELLED" || state === "REFUNDED";
}

export const PAYMENT_STATE_AR: Record<PaymentState, string> = {
  PENDING: "بانتظار الدفع",
  AUTHORIZED: "مُعتمد من البنك",
  PAID: "مدفوع",
  FAILED: "فشل الدفع",
  CANCELLED: "ألغي الدفع",
  REFUNDED: "مسترجع",
  PARTIALLY_REFUNDED: "مسترجع جزئيًا",
};
