import test from "node:test";
import assert from "node:assert/strict";
import {
  EGYPT_GOVERNORATES,
  applyBps,
  assertBalanced,
  canTransition,
  computeCommission,
  computeOrderTotals,
  DEFAULT_COMMISSION_RULE,
  eventFingerprint,
  formatEGP,
  postCodDelivery,
  signPayload,
  verifySignature,
} from "../src/index";

test("there are exactly 27 governorates with unique codes", () => {
  assert.equal(EGYPT_GOVERNORATES.length, 27);
  assert.equal(new Set(EGYPT_GOVERNORATES.map((g) => g.code)).size, 27);
  assert.equal(new Set(EGYPT_GOVERNORATES.map((g) => g.isoCode)).size, 27);
});

test("money stays in integer piastres", () => {
  assert.equal(applyBps(6000, 1000), 600);
  assert.equal(applyBps(333, 1000), 33);
  assert.equal(formatEGP(7500), "75.00 EGP");
  assert.throws(() => applyBps(1000, 20000));
});

test("order totals: customer pays goods plus delivery minus discount", () => {
  const totals = computeOrderTotals({
    itemsSubtotalMinor: 6000,
    deliveryFeeMinor: 1500,
    customerDiscountMinor: 500,
    merchantDiscountMinor: 0,
  });
  assert.equal(totals.customerTotalMinor, 7000);
  assert.equal(totals.merchantNetMinor, 6000);
});

test("commission is 10% by default and never exceeds the merchant net", () => {
  const commission = computeCommission(DEFAULT_COMMISSION_RULE, {
    itemsSubtotalMinor: 6000,
    merchantNetMinor: 6000,
    deliveryFeeMinor: 1500,
  });
  assert.equal(commission.commissionMinor, 600);

  const capped = computeCommission(
    { rateBps: 10000, fixedFeeMinor: 0, basis: "GOODS_SUBTOTAL", maxFeeMinor: null, minFeeMinor: null },
    { itemsSubtotalMinor: 6000, merchantNetMinor: 6000, deliveryFeeMinor: 0 },
  );
  assert.equal(capped.commissionMinor, 6000);
});

test("the cash-on-delivery posting balances", () => {
  const entry = postCodDelivery({
    merchantId: "m1",
    orderId: "o1",
    customerTotalMinor: 7500,
    merchantNetMinor: 5400,
    commissionMinor: 600,
    deliveryFeeMinor: 1500,
    occurredAt: new Date(),
  });
  assertBalanced(entry.lines);
  const debits = entry.lines.filter((l) => l.direction === "DEBIT").reduce((a, l) => a + l.amountMinor, 0);
  assert.equal(debits, 7500);
});

test("an unbalanced entry is refused", () => {
  assert.throws(() =>
    assertBalanced([
      { accountType: "CASH_IN_TRANSIT", direction: "DEBIT", amountMinor: 100 },
      { accountType: "PLATFORM_REVENUE", direction: "CREDIT", amountMinor: 99 },
    ]),
  );
});

test("the order state machine refuses skips", () => {
  assert.equal(canTransition("AWAITING_MERCHANT", "CONFIRMED"), true);
  assert.equal(canTransition("CONFIRMED", "DELIVERED"), false);
  assert.equal(canTransition("DELIVERED", "CONFIRMED"), false);
});

test("kashier signatures verify and tampering is caught", () => {
  const payload = { merchantOrderId: "GG-2026-001000", status: "SUCCESS", amount: "75.00" };
  const signature = signPayload(payload, "secret");
  assert.equal(verifySignature({ ...payload, signature }, "secret").ok, true);
  assert.equal(verifySignature({ ...payload, amount: "1.00", signature }, "secret").ok, false);
  assert.equal(verifySignature(payload, "secret").reason, "missing_signature");
});

test("event fingerprints are stable and collision-resistant", () => {
  const a = eventFingerprint({ eventId: "e1", amount: "1" });
  const b = eventFingerprint({ eventId: "e1", amount: "1" });
  const c = eventFingerprint({ eventId: "e1", amount: "2" });
  assert.equal(a, b);
  assert.notEqual(a, c);
});
