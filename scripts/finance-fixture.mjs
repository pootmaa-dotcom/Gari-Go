/**
 * Creates real money movement so a backup has something financial to prove:
 * delivers one order and refunds part of it. Used by verify-backup.sh.
 *
 *   node scripts/finance-fixture.mjs http://localhost:4000/api/v1
 */
const api = process.argv[2] ?? "http://localhost:4000/api/v1";

const request = async (method, path, { body, token, merchantId } = {}) => {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: {
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(merchantId ? { "x-merchant-id": merchantId } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

const merchant = await request("POST", "/auth/login", {
  body: { phone: "+201000000001", password: "Passw0rd!23" },
});
if (merchant.status !== 201) throw new Error(`merchant login ${merchant.status}`);
const token = merchant.body.accessToken;
const merchantId = merchant.body.user.merchantIds[0];

const admin = await request("POST", "/auth/login", {
  body: { phone: "+201200000009", password: "Passw0rd!23" },
});
if (admin.status !== 201) throw new Error(`admin login ${admin.status}`);

const orders = await request("GET", "/merchant/orders", { token, merchantId });
if (!Array.isArray(orders.body)) throw new Error(`order list ${orders.status}`);
const target = orders.body.find((o) => o.status === "AWAITING_MERCHANT" || o.status === "CONFIRMED");
if (!target) {
  console.log("no order to deliver");
  process.exit(0);
}
for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"]) {
  const step = await request("PATCH", `/merchant/orders/${target.id}/status`, { token, merchantId, body: { status } });
  if (step.status !== 200) throw new Error(`status ${status}: ${step.status}`);
}
const refund = await request("POST", `/admin/orders/${target.id}/refund`, {
  token: admin.body.accessToken,
  body: { amountMinor: 500, reason: "اختبار النسخ الاحتياطي" },
});
if (refund.status !== 201) throw new Error(`refund ${refund.status}`);

console.log(`delivered ${target.code}, refunded 500 piastres`);
