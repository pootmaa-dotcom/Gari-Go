#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
/**
 * End-to-end smoke test for the Gari Go API.
 *
 * It exercises the real database through the real HTTP API: geography,
 * authentication, catalog, a cash-on-delivery order, the commission and ledger
 * postings, per-merchant isolation, the settlement preview and the Kashier
 * webhook guards (signature, replay, duplicate).
 *
 * Usage:  node scripts/smoke.mjs [baseUrl]
 * Needs the API running and the database seeded.
 */
import { createHmac } from "node:crypto";

const BASE = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? "http://localhost:4000/api/v1").replace(/\/$/, "");
const WEBHOOK_SECRET = process.env.KASHIER_WEBHOOK_SECRET ?? "local-test-webhook-secret";

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` :: ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}

async function call(method, path, { token, body, headers = {}, expectStatus, base = BASE, raw } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      accept: "application/json",
      ...(body && !raw ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ? raw : body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (expectStatus !== undefined) {
    check(`${method} ${path} -> ${expectStatus}`, res.status === expectStatus, `got ${res.status} ${text.slice(0, 200)}`);
  }
  return { status: res.status, body: json };
}

function canonical(payload) {
  return Object.keys(payload)
    .sort()
    .filter((k) => k !== "signature" && k !== "mode")
    .filter((k) => payload[k] !== null && payload[k] !== undefined && payload[k] !== "")
    .map((k) => `${k}=${payload[k]}`)
    .join("&");
}

function sign(payload) {
  return createHmac("sha256", WEBHOOK_SECRET).update(canonical(payload), "utf8").digest("hex");
}

async function main() {
  console.log(`Gari Go smoke test against ${BASE}\n`);

  console.log("1. health and database");
  const health = await call("GET", "/health", { expectStatus: 200 });
  check("database is up", health.body?.database === "up", JSON.stringify(health.body));
  check("27 governorates seeded", health.body?.governorates === 27, String(health.body?.governorates));
  check("redis is not required", health.body?.redisRequired === false);

  console.log("\n2. geography");
  const govs = await call("GET", "/geo/governorates");
  check("the governorate list is not public", govs.status === 401, String(govs.status));
  const units = await call("GET", "/geo/governorates/19/units", { expectStatus: 200 });
  const markazNames = (units.body?.units ?? []).map((u) => u.nameEn);
  check("markaz present as data", markazNames.includes("Sohag Markaz"), markazNames.join(","));
  const sohagMarkaz = (units.body?.units ?? []).find((u) => u.nameEn === "Sohag Markaz");
  check(
    "neighborhoods nested under the markaz",
    (sohagMarkaz?.children?.length ?? 0) >= 3,
    JSON.stringify(sohagMarkaz?.children?.map((c) => c.nameEn)),
  );

  console.log("\n2b. location model (governorate -> markaz -> neighborhood)");
  const locations = await call("GET", "/geo/locations", { expectStatus: 200 });
  const visibleGovernorates = locations.body?.locations ?? [];
  check("only governorates the owner made visible are listed", visibleGovernorates.length === 1, String(visibleGovernorates.length));
  check("the visible one is Sohag", visibleGovernorates[0]?.code === 19, String(visibleGovernorates[0]?.code));
  const markazList = visibleGovernorates[0]?.units ?? [];
  check("Sohag has markaz as data", markazList.length === 2, String(markazList.length));
  const kawtharVisible = (markazList[0]?.children ?? []).some((c) => c.nameAr === "حي الكوثر");
  check("neighborhoods hang under a markaz", kawtharVisible, JSON.stringify(markazList[0]?.children?.map((c) => c.nameAr)));
  const hiddenListed = visibleGovernorates.some((g) => g.code === 1);
  check("Cairo is seeded but hidden until the owner shows it", hiddenListed === false);

  console.log("\n3. customer authentication");
  const phone = `+2012${String(Math.floor(Math.random() * 90000000) + 10000000)}`;
  const registered = await call("POST", "/auth/register", {
    body: { phone, fullName: "Smoke Tester", password: "Passw0rd!23" },
    expectStatus: 201,
  });
  check("register returns an access token", typeof registered.body?.accessToken === "string");
  check("register returns a refresh token", typeof registered.body?.refreshToken === "string");

  const login = await call("POST", "/auth/login", {
    body: { phone: "+201200000001", password: "Passw0rd!23" },
    expectStatus: 201,
  });
  const customerToken = login.body?.accessToken;
  check("seeded customer can log in", typeof customerToken === "string");

  const badLogin = await call("POST", "/auth/login", { body: { phone: "+201200000001", password: "wrong-pass1" } });
  check("wrong password is rejected with 401", badLogin.status === 401, String(badLogin.status));

  const me = await call("GET", "/auth/me", { token: customerToken, expectStatus: 200 });
  check("me returns the customer profile", me.body?.phone === "+201200000001", JSON.stringify(me.body?.phone));

  const addresses = await call("GET", "/auth/me/addresses", { token: customerToken, expectStatus: 200 });
  const addressId = addresses.body?.[0]?.id;
  check("customer has a seeded address", typeof addressId === "string", JSON.stringify(addresses.body));

  // a customer who has just registered has no address, and without one cannot
  // check out at all, so creating one is part of the flow and not a nicety
  const freshAddresses = await call("GET", "/auth/me/addresses", { token: registered.body?.accessToken, expectStatus: 200 });
  check("a new customer starts with no address", (freshAddresses.body ?? []).length === 0, String((freshAddresses.body ?? []).length));
  const unitsForNewAddress = await call("GET", "/geo/governorates/19/units", { expectStatus: 200 });
  const firstUnit = (unitsForNewAddress.body?.units ?? [])[0];
  const createdAddress = await call("POST", "/auth/me/addresses", {
    token: registered.body?.accessToken,
    body: { adminUnitId: firstUnit?.id, street: "شارع اختبار 12", label: "المنزل" },
    expectStatus: 201,
  });
  check("a customer can create their own address", typeof createdAddress.body?.id === "string", JSON.stringify(createdAddress.body ?? {}));
  const afterCreate = await call("GET", "/auth/me/addresses", { token: registered.body?.accessToken, expectStatus: 200 });
  check("the first address becomes the default", afterCreate.body?.[0]?.isDefault === true, JSON.stringify(afterCreate.body?.[0] ?? {}));
  const badAddress = await call("POST", "/auth/me/addresses", {
    token: registered.body?.accessToken,
    body: { adminUnitId: "no-such-area", street: "شارع اختبار" },
  });
  check("an address in an unknown area is refused", badAddress.status === 400, String(badAddress.status));

  const unauth = await call("GET", "/orders");
  check("protected route rejects anonymous callers", unauth.status === 401, String(unauth.status));

  console.log("\n4. public catalog");
  const merchants = await call("GET", "/catalog/merchants?governorate=19", { expectStatus: 200 });
  check("merchants listed for Sohag", (merchants.body?.merchants?.length ?? 0) >= 2, String(merchants.body?.merchants?.length));
  const storefront = await call("GET", "/catalog/merchants/sohag-fresh-market", { expectStatus: 200 });
  const products = storefront.body?.products ?? [];
  check("storefront returns products", products.length === 3, String(products.length));
  const tomatoes = products.find((p) => p.nameEn === "Tomatoes 1kg");
  check("product prices are integer piastres", tomatoes?.priceMinor === 2500, String(tomatoes?.priceMinor));

  console.log("\n5. cash on delivery order and commission");
  const order = await call("POST", "/orders", {
    token: customerToken,
    body: {
      merchantSlug: "sohag-fresh-market",
      addressId,
      items: [
        { productId: tomatoes.id, quantity: 2 },
        { productId: products.find((p) => p.nameEn === "Baladi Bread 5 pack").id, quantity: 1 },
      ],
      paymentMethod: "CASH_ON_DELIVERY",
    },
    headers: { "idempotency-key": `smoke-${Date.now()}` },
    expectStatus: 201,
  });
  check("order created", typeof order.body?.id === "string", JSON.stringify(order.body).slice(0, 300));
  check("items subtotal is 6000 piastres", order.body?.itemsSubtotalMinor === 6000, String(order.body?.itemsSubtotalMinor));
  check("delivery fee applied from the zone", order.body?.deliveryFeeMinor === 1500, String(order.body?.deliveryFeeMinor));
  check("total is subtotal plus delivery", order.body?.totalMinor === 7500, String(order.body?.totalMinor));
  check(
    "with no commission rule configured the order is not charged one",
    order.body?.commissionMinor === 0 && order.body?.commissionRateBps === 0,
    JSON.stringify({ c: order.body?.commissionMinor, r: order.body?.commissionRateBps }),
  );
  check(
    "the merchant keeps the whole goods total when nothing is configured",
    order.body?.merchantNetMinor === 6000,
    String(order.body?.merchantNetMinor),
  );

  // Card orders are a switch (section 22 proves both sides). Here: with the
  // switch on, the order exists and its payment is waiting, not taken.
  const cardAttempt = await call("POST", "/orders", {
    token: customerToken,
    headers: { "idempotency-key": `card-early-${Date.now()}` },
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "KASHIER_CARD" },
    expectStatus: 201,
  });
  check(
    "a card order starts with its payment pending, never paid",
    cardAttempt.body?.paymentStatus === "PENDING",
    String(cardAttempt.body?.paymentStatus),
  );

  console.log("\n6. merchant console and tenant isolation");
  const ownerLogin = await call("POST", "/auth/login", { body: { phone: "+201000000001", password: "Passw0rd!23" }, expectStatus: 201 });
  const ownerToken = ownerLogin.body?.accessToken;
  const freshMerchantId = ownerLogin.body?.user?.merchantIds?.[0];
  check("merchant owner logs in with a merchant id", typeof freshMerchantId === "string");

  const ownerProducts = await call("GET", "/merchant/products", { token: ownerToken, expectStatus: 200 });
  check("owner sees only their own 3 products", ownerProducts.body?.length === 3, String(ownerProducts.body?.length));

  const pharmacyLogin = await call("POST", "/auth/login", { body: { phone: "+201000000002", password: "Passw0rd!23" }, expectStatus: 201 });
  const pharmacyToken = pharmacyLogin.body?.accessToken;
  const pharmacyProducts = await call("GET", "/merchant/products", { token: pharmacyToken, expectStatus: 200 });
  check("second merchant sees only their own 2 products", pharmacyProducts.body?.length === 2, String(pharmacyProducts.body?.length));
  const leaked = pharmacyProducts.body?.some((p) => p.nameEn === "Tomatoes 1kg");
  check("no cross-merchant leakage in the product list", leaked === false);

  const crossTenant = await call("GET", "/merchant/products", {
    token: pharmacyToken,
    headers: { "x-merchant-id": freshMerchantId },
  });
  check("merchant B cannot act as merchant A (403)", crossTenant.status === 403, String(crossTenant.status));

  const ownedOrder = await call("PATCH", `/merchant/orders/${order.body.id}/status`, {
    token: ownerToken,
    body: { status: "CONFIRMED" },
    expectStatus: 200,
  });
  check("order moves to CONFIRMED", ownedOrder.body?.status === "CONFIRMED", String(ownedOrder.body?.status));

  const illegal = await call("PATCH", `/merchant/orders/${order.body.id}/status`, {
    token: ownerToken,
    body: { status: "DELIVERED" },
  });
  check("illegal state transition is refused", illegal.status >= 400, String(illegal.status));

  for (const status of ["PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"]) {
    const step = await call("PATCH", `/merchant/orders/${order.body.id}/status`, { token: ownerToken, body: { status } });
    check(`order moves to ${status}`, step.body?.status === status, String(step.body?.status));
  }

  console.log("\n7. finance: ledger, balance, settlement");
  const balance = await call("GET", "/merchant/finance/balance", { token: ownerToken, expectStatus: 200 });
  check("merchant balance grew by the net amount", balance.body?.availableMinor === 6000, String(balance.body?.availableMinor));
  check("no commission is booked while no rate exists", balance.body?.lifetimeCommissionMinor === 0, String(balance.body?.lifetimeCommissionMinor));

  const ledger = await call("GET", "/merchant/finance/ledger", { token: ownerToken, expectStatus: 200 });
  check("ledger has a merchant payable line", (ledger.body ?? []).some((l) => l.accountType === "MERCHANT_PAYABLE" && l.direction === "CREDIT"));
  check("ledger entry is tied to the delivered order", (ledger.body ?? []).some((l) => l.kind === "ORDER_DELIVERED_COD"));

  const adminLogin = await call("POST", "/auth/login", { body: { phone: "+201200000009", password: "Passw0rd!23" }, expectStatus: 201 });
  const adminToken = adminLogin.body?.accessToken;
  const adminGeo = await call("GET", "/admin/geo", { token: adminToken, expectStatus: 200 });
  check("admin sees all 27 governorates including hidden ones", adminGeo.body?.governorates?.length === 27, String(adminGeo.body?.governorates?.length));
  const cairo = adminGeo.body?.governorates?.find((g) => g.code === 1);
  check("hidden governorate carries its flags", cairo?.isVisible === false && cairo?.isOpen === false, JSON.stringify(cairo && { v: cairo.isVisible, o: cairo.isOpen }));

  const integrity = await call("GET", "/admin/finance/integrity", { token: adminToken, expectStatus: 200 });
  check("the whole ledger balances (debits = credits)", integrity.body?.balanced === true, JSON.stringify(integrity.body));

  const from = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
  const to = new Date(Date.now() + 60 * 1000).toISOString();
  const preview = await call("GET", `/merchant/finance/settlements/preview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
    token: ownerToken,
    expectStatus: 200,
  });
  check("settlement preview counts the delivered order", preview.body?.orderCount === 1, String(preview.body?.orderCount));
  check("settlement preview nets the merchant amount", preview.body?.netMinor === 6000, String(preview.body?.netMinor));

  const settlement = await call("POST", "/merchant/finance/settlements", {
    token: ownerToken,
    body: { from, to },
    expectStatus: 201,
  });
  check("settlement created for approval", settlement.body?.status === "PENDING_APPROVAL", String(settlement.body?.status));

  // approval comes before the payout, and the payout records a bank reference
  const payBeforeApproval = await call("POST", `/admin/finance/settlements/${settlement.body.id}/pay`, {
    token: adminToken,
    body: { payoutReference: "BANK-1" },
  });
  check(
    "a settlement cannot be paid before it is approved",
    payBeforeApproval.status === 409,
    String(payBeforeApproval.status),
  );
  const approval = await call("POST", `/admin/finance/settlements/${settlement.body.id}/approve`, {
    token: adminToken,
    expectStatus: 201,
  });
  check("the owner approves the settlement", approval.body?.status === "APPROVED", String(approval.body?.status));
  const paid = await call("POST", `/admin/finance/settlements/${settlement.body.id}/pay`, {
    token: adminToken,
    body: { payoutReference: "BANK-2026-0001" },
    expectStatus: 201,
  });
  check("then it is paid with a bank reference", paid.body?.status === "PAID", String(paid.body?.status));

  console.log("\n8. Kashier webhook hardening");
  const basePayload = {
    merchantOrderId: order.body.code,
    transactionId: `tx-${Date.now()}`,
    status: "SUCCESS",
    amount: "75.00",
    timestamp: String(Math.floor(Date.now() / 1000)),
  };

  const unsigned = await call("POST", "/webhooks/kashier", { body: basePayload });
  check("unsigned callback is rejected", unsigned.status === 401, String(unsigned.status));

  const tampered = { ...basePayload, amount: "1.00", signature: sign(basePayload) };
  const tamperedRes = await call("POST", "/webhooks/kashier", { body: tampered });
  check("tampered callback is rejected", tamperedRes.status === 401, String(tamperedRes.status));

  const stale = { ...basePayload, timestamp: String(Math.floor(Date.now() / 1000) - 4000) };
  const staleRes = await call("POST", "/webhooks/kashier", { body: { ...stale, signature: sign(stale) } });
  check("stale callback outside the replay window is rejected", staleRes.status === 401, String(staleRes.status));

  const signed = { ...basePayload, signature: sign(basePayload) };
  const first = await call("POST", "/webhooks/kashier", { body: signed, expectStatus: 200 });
  check("valid signed callback is processed", first.body?.status === "processed", JSON.stringify(first.body));

  const replay = await call("POST", "/webhooks/kashier", { body: signed, expectStatus: 200 });
  check("identical replay is treated as a duplicate", replay.body?.status === "duplicate", JSON.stringify(replay.body));

  console.log("\n9. geo enforcement: hidden areas cannot be reached");
  const anonGov = await call("GET", "/geo/governorates");
  check("public governorate list is not anonymous", anonGov.status === 401, String(anonGov.status));
  const adminGov = await call("GET", "/geo/governorates", { token: adminToken, expectStatus: 200 });
  check("admin still sees all 27 governorates", adminGov.body?.governorates?.length === 27, String(adminGov.body?.governorates?.length));

  const sohagUnits = locations.body?.locations?.[0]?.units ?? [];
  const markazId = sohagUnits[0]?.id;
  const kawtharId = (sohagUnits[0]?.children ?? []).find((c) => c.nameAr === "حي الكوثر")?.id;
  check("markaz and neighborhood ids resolved", Boolean(markazId && kawtharId), `${markazId} / ${kawtharId}`);

  // (a) governorate visible, markaz hidden
  await call("PATCH", `/admin/geo/units/${markazId}`, { token: adminToken, body: { isVisible: false }, expectStatus: 200 });
  const hiddenMarkazList = await call("GET", `/catalog/merchants?governorate=19&unit=${kawtharId}`, { expectStatus: 200 });
  check("no merchants listed when the markaz is hidden", hiddenMarkazList.body?.merchants?.length === 0, String(hiddenMarkazList.body?.merchants?.length));
  const hiddenMarkazOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" },
  });
  check("order refused when the markaz is hidden", hiddenMarkazOrder.status === 400, String(hiddenMarkazOrder.status));
  const hiddenMarkazStore = await call("GET", "/catalog/merchants/sohag-fresh-market", { expectStatus: 200 });
  check("storefront itself stays readable for browsing", Boolean(hiddenMarkazStore.body?.slug));
  await call("PATCH", `/admin/geo/units/${markazId}`, { token: adminToken, body: { isVisible: true }, expectStatus: 200 });
  const restoredList = await call("GET", `/catalog/merchants?governorate=19&unit=${kawtharId}`, { expectStatus: 200 });
  check("merchants return once the markaz is visible again", (restoredList.body?.merchants?.length ?? 0) > 0, String(restoredList.body?.merchants?.length));

  // (b) the whole governorate hidden: no route accepts an order
  await call("PATCH", "/admin/geo/governorates/19", { token: adminToken, body: { isVisible: false }, expectStatus: 200 });
  const closedGovOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" },
  });
  check("order refused when the governorate is hidden", closedGovOrder.status === 400, String(closedGovOrder.status));
  const closedLocations = await call("GET", "/geo/locations", { expectStatus: 200 });
  check("hidden governorate disappears from the picker", (closedLocations.body?.locations?.length ?? 0) === 0, String(closedLocations.body?.locations?.length));
  await call("PATCH", "/admin/geo/governorates/19", { token: adminToken, body: { isVisible: true, isOpen: true }, expectStatus: 200 });
  const reopened = await call("GET", "/geo/locations", { expectStatus: 200 });
  check("governorate returns when the owner shows it again", (reopened.body?.locations?.length ?? 0) === 1, String(reopened.body?.locations?.length));

  console.log("\n10. staff accounts and permissions");
  const roles = await call("GET", "/admin/roles", { token: adminToken, expectStatus: 200 });
  const clerkRole = (roles.body ?? []).find((r) => r.key === "orders-clerk");
  const accountantRole = (roles.body ?? []).find((r) => r.key === "accountant");
  check("ready-made roles are seeded", (roles.body?.length ?? 0) >= 4, String(roles.body?.length));

  const clerkEmail = `clerk-${Date.now()}@garigo.test`;
  const createdClerk = await call("POST", "/admin/staff", {
    token: adminToken,
    body: { email: clerkEmail, fullName: "Smoke Clerk", password: "Passw0rd!23", roleId: clerkRole?.id },
    expectStatus: 201,
  });
  check("owner creates a staff account", typeof createdClerk.body?.id === "string", JSON.stringify(createdClerk.body).slice(0, 200));

  const clerkLogin = await call("POST", "/auth/staff/login", {
    body: { email: clerkEmail, password: "Passw0rd!23" },
    expectStatus: 201,
  });
  const clerkToken = clerkLogin.body?.accessToken;
  check("staff logs in with email and password", typeof clerkToken === "string");

  const clerkOrders = await call("GET", "/admin/orders", { token: clerkToken });
  check("orders clerk can read orders", clerkOrders.status === 200, String(clerkOrders.status));

  const clerkFinance = await call("GET", "/admin/finance/integrity", { token: clerkToken });
  check("orders clerk is refused on the finance route", clerkFinance.status === 403, String(clerkFinance.status));

  const clerkStaffCreate = await call("POST", "/admin/staff", {
    token: clerkToken,
    body: { email: `x-${Date.now()}@garigo.test`, fullName: "Nope", password: "Passw0rd!23", roleId: clerkRole?.id },
  });
  check("orders clerk is refused on staff creation", clerkStaffCreate.status === 403, String(clerkStaffCreate.status));

  const clerkGeo = await call("PATCH", "/admin/geo/governorates/19", { token: clerkToken, body: { isVisible: true } });
  check("orders clerk is refused on geography", clerkGeo.status === 403, String(clerkGeo.status));

  const clerkMerchants = await call("GET", "/admin/merchants", { token: clerkToken });
  check("orders clerk is refused on merchant review", clerkMerchants.status === 403, String(clerkMerchants.status));

  const selfEdit = await call("PATCH", `/admin/staff/${createdClerk.body.id}`, {
    token: clerkToken,
    body: { isActive: false },
  });
  check("staff cannot edit their own account", selfEdit.status === 403, String(selfEdit.status));

  // a role change applies to the existing token, without a restart
  await call("PATCH", `/admin/staff/${createdClerk.body.id}`, {
    token: adminToken,
    body: { roleId: accountantRole?.id },
    expectStatus: 200,
  });
  const clerkFinanceAfter = await call("GET", "/admin/finance/integrity", { token: clerkToken });
  check("promotion takes effect on the same token", clerkFinanceAfter.status === 200, String(clerkFinanceAfter.status));
  const clerkOrdersAfter = await call("GET", "/admin/orders", { token: clerkToken });
  check("the new role drops what it does not include", clerkOrdersAfter.status === 403, String(clerkOrdersAfter.status));

  // deactivation ends the session
  await call("PATCH", `/admin/staff/${createdClerk.body.id}`, { token: adminToken, body: { isActive: false }, expectStatus: 200 });
  const clerkAfterDeactivate = await call("GET", "/admin/finance/integrity", { token: clerkToken });
  check("deactivated staff token stops working", clerkAfterDeactivate.status === 403 || clerkAfterDeactivate.status === 401, String(clerkAfterDeactivate.status));
  const clerkLoginAgain = await call("POST", "/auth/staff/login", { body: { email: clerkEmail, password: "Passw0rd!23" } });
  check("deactivated staff cannot log in again", clerkLoginAgain.status === 401, String(clerkLoginAgain.status));

  // no escalation: a staff manager without finance rights cannot create a finance role
  const hrRole = await call("POST", "/admin/roles", {
    token: adminToken,
    body: { key: `hr-${Date.now()}`, nameAr: "موارد بشرية", permissions: ["STAFF_MANAGE", "ORDERS_VIEW"] },
    expectStatus: 201,
  });
  const hrEmail = `hr-${Date.now()}@garigo.test`;
  await call("POST", "/admin/staff", {
    token: adminToken,
    body: { email: hrEmail, fullName: "Smoke HR", password: "Passw0rd!23", roleId: hrRole.body.id },
    expectStatus: 201,
  });
  const hrLogin = await call("POST", "/auth/staff/login", { body: { email: hrEmail, password: "Passw0rd!23" }, expectStatus: 201 });
  const escalation = await call("POST", "/admin/roles", {
    token: hrLogin.body?.accessToken,
    body: { key: `escalate-${Date.now()}`, nameAr: "تصعيد", permissions: ["FINANCE_VIEW"] },
  });
  check("staff cannot grant permissions they do not hold", escalation.status === 403, String(escalation.status));

  // a staff account can change its own password, and that ends its other sessions
  const staffPwEmail = `pw-${Date.now()}@garigo.test`;
  const staffPwCreated = await call("POST", "/admin/staff", {
    token: adminToken,
    body: { email: staffPwEmail, fullName: "حساب كلمة السر", password: "Passw0rd!23", roleId: clerkRole?.id },
    expectStatus: 201,
  });
  const staffPwLogin = await call("POST", "/auth/staff/login", {
    body: { email: staffPwEmail, password: "Passw0rd!23" },
    expectStatus: 201,
  });
  const staffPwToken = staffPwLogin.body?.accessToken;
  const staffPwRefresh = staffPwLogin.body?.refreshToken;
  const staffPwChange = await call("POST", "/auth/staff/password", {
    token: staffPwToken,
    body: { currentPassword: "Passw0rd!23", newPassword: "NewStaffPass!24" },
    expectStatus: 201,
  });
  check("a staff account can change its own password", staffPwChange.body?.changed === true, JSON.stringify(staffPwChange.body ?? {}));
  const staffStaleAccess = await call("GET", "/admin/orders", { token: staffPwToken });
  check("a staff access token from before the change is refused at once", staffStaleAccess.status === 401, String(staffStaleAccess.status));
  const staffOldRefresh = await call("POST", "/auth/staff/refresh", { body: { refreshToken: staffPwRefresh } });
  check("a staff refresh token from before the change is refused", staffOldRefresh.status === 401, String(staffOldRefresh.status));
  const staffOldPassword = await call("POST", "/auth/staff/login", { body: { email: staffPwEmail, password: "Passw0rd!23" } });
  check("the staff member's old password stops working", staffOldPassword.status === 401, String(staffOldPassword.status));

  const auditRows = await call("GET", "/admin/audit", { token: adminToken, expectStatus: 200 });
  const actions = (auditRows.body ?? []).map((r) => r.action);
  check("staff creation is in the audit trail", actions.includes("STAFF_CREATED"), actions.slice(0, 6).join(","));
  check("role changes are in the audit trail", actions.includes("ROLE_PERMISSIONS_CHANGED") || actions.includes("ROLE_CREATED"), actions.slice(0, 8).join(","));

  console.log("\n11. money is finance-only, and the audit names a real person");
  const clerk2Email = `clerk2-${Date.now()}@garigo.test`;
  await call("POST", "/admin/staff", {
    token: adminToken,
    body: { email: clerk2Email, fullName: "Smoke Clerk Two", password: "Passw0rd!23", roleId: clerkRole?.id },
    expectStatus: 201,
  });
  const clerk2 = await call("POST", "/auth/staff/login", { body: { email: clerk2Email, password: "Passw0rd!23" }, expectStatus: 201 });
  const clerk2Token = clerk2.body?.accessToken;

  const clerkOverview = await call("GET", "/admin/overview", { token: clerk2Token, expectStatus: 200 });
  const overviewBody = clerkOverview.body ?? {};
  check(
    "an orders-only account gets no revenue figures on the overview",
    overviewBody.moneyVisible === false &&
      overviewBody.commissionMinor === undefined &&
      overviewBody.deliveredGmvMinor === undefined,
    JSON.stringify(overviewBody),
  );
  check(
    "the overview still gives an orders-only account the counts it may see",
    typeof overviewBody.orders === "number" && typeof overviewBody.activeMerchants === "number",
    JSON.stringify(overviewBody),
  );

  const clerkSettlements = await call("GET", "/admin/settlements", { token: clerk2Token });
  check("orders clerk is refused on payouts", clerkSettlements.status === 403, String(clerkSettlements.status));

  const clerkOrdersMoney = await call("GET", "/admin/orders", { token: clerk2Token, expectStatus: 200 });
  const rowsWithMoney = (clerkOrdersMoney.body ?? []).filter((row) => row.commissionMinor !== null);
  check(
    "no order row carries the platform cut for an orders-only account",
    rowsWithMoney.length === 0,
    `${rowsWithMoney.length} of ${(clerkOrdersMoney.body ?? []).length}`,
  );

  const ownerOverview = await call("GET", "/admin/overview", { token: adminToken, expectStatus: 200 });
  check(
    "the owner still sees the money",
    ownerOverview.body?.moneyVisible === true && typeof ownerOverview.body?.commissionMinor === "number",
    JSON.stringify(ownerOverview.body),
  );

  // the actor is taken from the token, not from the request body.
  // HR may only hand out permissions it holds itself, so it makes its own
  // narrow role first - which is also the escalation rule working.
  const hrOwnRole = await call("POST", "/admin/roles", {
    token: hrLogin.body?.accessToken,
    body: { key: `hr-own-${Date.now()}`, nameAr: "موظف موارد بشرية", permissions: ["STAFF_MANAGE", "ORDERS_VIEW"] },
    expectStatus: 201,
  });
  const forged = await call("POST", "/admin/staff", {
    token: hrLogin.body?.accessToken,
    body: {
      email: `forged-${Date.now()}@garigo.test`,
      fullName: "Forged Actor",
      password: "Passw0rd!23",
      roleId: hrOwnRole.body?.id,
      actorEmail: "someone-else@garigo.test",
      actorStaffId: "not-a-real-staff-id",
      actorId: "not-a-real-user-id",
    },
    expectStatus: 201,
  });
  const auditAfter = await call("GET", "/admin/audit", { token: adminToken, expectStatus: 200 });
  const forgedRow = (auditAfter.body ?? []).find(
    (row) => row.action === "STAFF_CREATED" && row.entityId === forged.body?.id,
  );
  check(
    "the audit names the staff member who did it, not a generic label",
    forgedRow?.actorEmail === hrEmail && forgedRow?.actorKind === "staff",
    JSON.stringify(forgedRow ?? {}).slice(0, 240),
  );
  check(
    "an actor cannot be forged through the request body",
    (auditAfter.body ?? []).every((row) => row.actorEmail !== "someone-else@garigo.test"),
    "found a forged actor in the trail",
  );
  const ownerRows = (auditAfter.body ?? []).filter((row) => row.actorKind === "owner");
  check("owner actions are recorded as the owner", ownerRows.length > 0, String(ownerRows.length));

  console.log("\n12. fees and taxes: nothing is invented");
  const feeSheet = await call("GET", "/admin/fee-rules", { token: adminToken, expectStatus: 200 });
  const feeKinds = feeSheet.body?.kinds ?? [];
  check("the rate sheet lists every fee kind", feeKinds.length === 5, String(feeKinds.length));
  check(
    "no rate ships configured",
    feeKinds.every((k) => k.configured === false && (k.rules ?? []).length === 0),
    JSON.stringify(feeKinds.map((k) => [k.kind, k.configured])),
  );

  const merchantLogin = await call("POST", "/auth/login", { body: { phone: "+201000000001", password: "Passw0rd!23" }, expectStatus: 201 });
  const merchantToken = merchantLogin.body?.accessToken;
  const emptyPreview = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=10000&deliveryFeeMinor=1500", {
    token: merchantToken,
    expectStatus: 200,
  });
  check(
    "with no rules, the preview adds no fee and invents no tax",
    (emptyPreview.body?.lines ?? []).length === 0,
    JSON.stringify(emptyPreview.body?.lines ?? []),
  );
  check(
    "the merchant's delivery charge is its own line on the invoice",
    emptyPreview.body?.deliveryLine?.amountMinor === 1500,
    JSON.stringify(emptyPreview.body?.deliveryLine ?? null),
  );
  check(
    "the customer total is the goods plus delivery, nothing added",
    emptyPreview.body?.customerTotalMinor === 11500,
    String(emptyPreview.body?.customerTotalMinor),
  );
  check(
    "tax and commission are reported as unconfigured, not as zero",
    (emptyPreview.body?.unconfigured ?? []).includes("TAX") &&
      (emptyPreview.body?.unconfigured ?? []).includes("PLATFORM_COMMISSION"),
    JSON.stringify(emptyPreview.body?.unconfigured ?? []),
  );
  const unconfiguredKinds = (emptyPreview.body?.kinds ?? []).filter((k) => k.configured === false);
  check(
    "the console is told which kinds have no rate",
    unconfiguredKinds.length === 4 && !(emptyPreview.body?.unconfigured ?? []).includes("PAYMENT_FEE"),
    JSON.stringify(emptyPreview.body?.unconfigured ?? []),
  );

  // a real tax rule, entered by the owner, and what it does to the invoice
  const taxRule = await call("POST", "/admin/fee-rules", {
    token: adminToken,
    body: { kind: "TAX", labelAr: "ضريبة القيمة المضافة", rateBps: 1400, borneBy: "CUSTOMER", isEnabled: true },
    expectStatus: 201,
  });
  check("the owner can enter a tax rule", typeof taxRule.body?.id === "string", JSON.stringify(taxRule.body ?? {}));
  const taxedPreview = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=10000&deliveryFeeMinor=1500", {
    token: merchantToken,
    expectStatus: 200,
  });
  const taxLine = (taxedPreview.body?.lines ?? []).find((l) => l.kind === "TAX");
  check("a configured tax appears as its own line", taxLine?.amountMinor === 1400, JSON.stringify(taxLine ?? {}));
  check(
    "the customer total includes it exactly once",
    taxedPreview.body?.customerTotalMinor === 12900,
    String(taxedPreview.body?.customerTotalMinor),
  );

  // rounding: per line, then summed
  const rounding = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=3333", {
    token: merchantToken,
    expectStatus: 200,
  });
  const roundingLine = (rounding.body?.lines ?? []).find((l) => l.kind === "TAX");
  check(
    "each line is rounded before the sum (3333 * 14% = 466.62 -> 467)",
    roundingLine?.amountMinor === 467 && rounding.body?.customerTotalMinor === 3800,
    JSON.stringify({ line: roundingLine?.amountMinor, total: rounding.body?.customerTotalMinor }),
  );

  // the breakdown has to survive the order: a customer charged a fee must find
  // it on the order page, not only on the invoice they saw at checkout
  const taxedOrder = await call("POST", "/orders", {
    token: customerToken,
    body: {
      merchantSlug: "sohag-fresh-market",
      addressId,
      items: [{ productId: tomatoes.id, quantity: 2 }],
      paymentMethod: "CASH_ON_DELIVERY",
    },
    headers: { "idempotency-key": `smoke-fee-on-order-${Date.now()}` },
    expectStatus: 201,
  });
  const taxedOrderDetail = await call("GET", `/orders/${taxedOrder.body?.id}`, { token: customerToken, expectStatus: 200 });
  const orderTaxLine = (taxedOrderDetail.body?.pricingSnapshot?.lines ?? []).find((l) => l.kind === "TAX");
  check(
    "the order keeps the customer-borne fee with its label",
    orderTaxLine?.labelAr === "ضريبة القيمة المضافة" && orderTaxLine?.customerMinor > 0,
    JSON.stringify(orderTaxLine ?? {}),
  );
  check(
    "and the order total is the items, the delivery and that fee",
    taxedOrderDetail.body?.totalMinor ===
      taxedOrderDetail.body?.itemsSubtotalMinor + taxedOrderDetail.body?.deliveryFeeMinor + (orderTaxLine?.customerMinor ?? 0),
    JSON.stringify({
      total: taxedOrderDetail.body?.totalMinor,
      items: taxedOrderDetail.body?.itemsSubtotalMinor,
      delivery: taxedOrderDetail.body?.deliveryFeeMinor,
      fee: orderTaxLine?.customerMinor,
    }),
  );

  // the electronic payment fee exists only for electronic payments
  await call("POST", "/admin/fee-rules", {
    token: adminToken,
    body: { kind: "PAYMENT_FEE", labelAr: "رسوم الدفع الإلكتروني", rateBps: 250, borneBy: "SELLER", isEnabled: true },
    expectStatus: 201,
  });
  const codPreview = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=10000&paymentMethod=CASH_ON_DELIVERY", {
    token: merchantToken,
    expectStatus: 200,
  });
  check(
    "cash on delivery carries no electronic payment fee",
    !(codPreview.body?.lines ?? []).some((l) => l.kind === "PAYMENT_FEE"),
    JSON.stringify((codPreview.body?.lines ?? []).map((l) => l.kind)),
  );
  const cardPreview = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=10000&paymentMethod=KASHIER_CARD", {
    token: merchantToken,
    expectStatus: 200,
  });
  const paymentLine = (cardPreview.body?.lines ?? []).find((l) => l.kind === "PAYMENT_FEE");
  check(
    "a card payment carries it",
    paymentLine?.amountMinor === 250 && paymentLine?.sellerMinor === 250 && paymentLine?.customerMinor === 0,
    JSON.stringify(paymentLine ?? {}),
  );

  // turning the tax off puts the invoice back to no tax line
  await call("PATCH", `/admin/fee-rules/${taxRule.body.id}`, { token: adminToken, body: { isEnabled: false }, expectStatus: 200 });
  const untaxed = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=10000&deliveryFeeMinor=1500", {
    token: merchantToken,
    expectStatus: 200,
  });
  check(
    "disabling the tax removes the line rather than zeroing it",
    !(untaxed.body?.lines ?? []).some((l) => l.kind === "TAX") &&
      (untaxed.body?.unconfigured ?? []).includes("TAX"),
    JSON.stringify({ lines: (untaxed.body?.lines ?? []).map((l) => l.kind), unconfigured: untaxed.body?.unconfigured }),
  );

  console.log("\n13. a configured commission lands on the next order");
  await call("POST", "/admin/fee-rules", {
    token: adminToken,
    body: { kind: "PLATFORM_COMMISSION", labelAr: "عمولة المنصة", rateBps: 1000, borneBy: "SELLER", isEnabled: true },
    expectStatus: 201,
  });
  const commissioned = await call("POST", "/orders", {
    token: customerToken,
    body: {
      merchantSlug: "sohag-fresh-market",
      addressId,
      items: [
        { productId: tomatoes.id, quantity: 2 },
        { productId: products.find((p) => p.nameEn === "Baladi Bread 5 pack").id, quantity: 1 },
      ],
      paymentMethod: "CASH_ON_DELIVERY",
    },
    headers: { "idempotency-key": `smoke-commission-${Date.now()}` },
    expectStatus: 201,
  });
  check("the configured rate is charged on the new order", commissioned.body?.commissionMinor === 600, String(commissioned.body?.commissionMinor));
  check("merchant net drops by exactly that", commissioned.body?.merchantNetMinor === 5400, String(commissioned.body?.merchantNetMinor));
  check(
    "the customer total is unchanged by a seller-borne fee",
    commissioned.body?.totalMinor === 7500,
    String(commissioned.body?.totalMinor),
  );
  const snapshot = commissioned.body?.pricingSnapshot;
  check(
    "the order carries the breakdown it was priced with",
    Array.isArray(snapshot?.lines) && snapshot.lines.some((l) => l.kind === "PLATFORM_COMMISSION" && l.amountMinor === 600),
    JSON.stringify(snapshot?.lines ?? null).slice(0, 200),
  );

  console.log("\n14. seller registration: type first, requirements as data");
  const requirements = await call("GET", "/merchant/requirements", { expectStatus: 200 });
  check(
    "a business seller is asked for its paperwork",
    (requirements.body?.BUSINESS ?? []).length >= 3,
    String((requirements.body?.BUSINESS ?? []).length),
  );
  check(
    "an individual seller is asked for less",
    (requirements.body?.INDIVIDUAL ?? []).length >= 2 &&
      (requirements.body?.INDIVIDUAL ?? []).length < (requirements.body?.BUSINESS ?? []).length,
    String((requirements.body?.INDIVIDUAL ?? []).length),
  );

  const applicantPhone = `+2012${String(Date.now()).slice(-8)}`;
  const applicant = await call("POST", "/auth/register", {
    body: { phone: applicantPhone, fullName: "متقدم للاختبار", password: "Passw0rd!23" },
    expectStatus: 201,
  });
  const applicantToken = applicant.body?.accessToken;
  const registrationLocations = await call("GET", "/geo/locations", { expectStatus: 200 });
  const governorateCode = registrationLocations.body?.locations?.[0]?.code ?? 19;
  const application = await call("POST", "/merchant/apply", {
    token: applicantToken,
    body: { sellerType: "INDIVIDUAL", nameAr: "بقالة الاختبار", phone: applicantPhone, governorateCode },
    expectStatus: 201,
  });
  check("an application is created as a draft store", application.body?.status === "DRAFT", String(application.body?.status));
  check(
    "the chosen seller type is stored, not guessed",
    application.body?.sellerType === "INDIVIDUAL",
    String(application.body?.sellerType),
  );
  check(
    "the required documents are created as missing",
    (application.body?.requirements ?? []).length >= 2,
    String((application.body?.requirements ?? []).length),
  );
  const secondApplication = await call("POST", "/merchant/apply", {
    token: applicantToken,
    body: { sellerType: "BUSINESS", nameAr: "بقالة الاختبار ٢", phone: applicantPhone, governorateCode },
  });
  check("one account cannot open two stores", secondApplication.status === 400, String(secondApplication.status));

  console.log("\n15. a seller can only sell from the seller app");
  const customerOnMerchant = await call("GET", "/merchant/orders", { token: customerToken });
  check("a customer account is refused on merchant orders", customerOnMerchant.status === 403, String(customerOnMerchant.status));
  const customerPricing = await call("GET", "/merchant/pricing-preview?itemsSubtotalMinor=1000", { token: customerToken });
  check("a customer account is refused on the seller pricing preview", customerPricing.status === 403, String(customerPricing.status));
  const customerProduct = await call("POST", "/merchant/products", {
    token: customerToken,
    body: { nameAr: "منتج", priceMinor: 1000, categoryId: "x" },
  });
  check("a customer account cannot create a product", customerProduct.status === 403, String(customerProduct.status));
  const ownerApply = await call("POST", "/merchant/apply", {
    token: ownerToken,
    body: { sellerType: "BUSINESS", nameAr: "متجر تاني", phone: "+201000000001", governorateCode: 19 },
  });
  check("a seller with a store cannot open a second one", ownerApply.status === 400, String(ownerApply.status));

  // the customer app has no seller door: no route, no link, no invitation
  const customerAppDir = join(process.cwd(), "apps/customer-web/app");
  const routes = readdirSync(customerAppDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  check(
    "the customer app has no registration or seller route",
    !routes.some((route) => ["register", "sell", "seller", "merchant-register", "store"].includes(route)),
    routes.join(","),
  );
  const scanDirs = [join(process.cwd(), "apps/customer-web/app"), join(process.cwd(), "apps/customer-web/components")];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) {
        const text = readFileSync(full, "utf8");
        for (const phrase of ["localhost:3001", "افتح متجر", "سجّل متجرك", "أضف منتجاتك", "لوحة التاجر", "كن بائعًا"]) {
          if (text.includes(phrase)) offenders.push(`${entry.name}:${phrase}`);
        }
      }
    }
  };
  for (const dir of scanDirs) walk(dir);
  check("the customer app never points at the seller app or invites selling", offenders.length === 0, offenders.join(","));

  console.log("\n16. refunds reverse in proportion, from the order's own numbers");
  // deliver the commissioned order from section 13 so there is money to give back
  for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"]) {
    await call("PATCH", `/merchant/orders/${commissioned.body.id}/status`, { token: ownerToken, body: { status } });
  }
  const beforeRefund = await call("GET", "/merchant/finance/balance", { token: ownerToken, expectStatus: 200 });
  const balanceBefore = beforeRefund.body?.availableMinor;

  // an order that has not been delivered: nothing has been collected
  const merchantOrders = await call("GET", "/merchant/orders", { token: ownerToken, expectStatus: 200 });
  const undelivered = (merchantOrders.body ?? []).find(
    (row) => row.status !== "DELIVERED" && row.status !== "REFUNDED" && !row.status.startsWith("CANCELLED"),
  );
  check("there is an undelivered order to test against", typeof undelivered?.id === "string", JSON.stringify((merchantOrders.body ?? []).map((r) => r.status)));
  const tooEarly = await call("POST", `/admin/orders/${undelivered?.id}/refund`, {
    token: adminToken,
    body: { amountMinor: 100 },
  });
  check(
    "a refund on an order that was never delivered is refused",
    tooEarly.status === 400 || tooEarly.status === 403,
    String(tooEarly.status),
  );

  const tooMuch = await call("POST", `/admin/orders/${commissioned.body.id}/refund`, {
    token: adminToken,
    body: { amountMinor: 999999 },
  });
  check("a refund larger than what was collected is refused", tooMuch.status === 400, String(tooMuch.status));

  const refund = await call("POST", `/admin/orders/${commissioned.body.id}/refund`, {
    token: adminToken,
    body: { amountMinor: 1500, reason: "منتج تالف" },
    expectStatus: 201,
  });
  // 1500 of a 7500 order: merchant 5400/7500, commission 600/7500, delivery 1500/7500
  check("the merchant share is reversed in the order's own proportion", refund.body?.merchantShareMinor === 1080, String(refund.body?.merchantShareMinor));
  check("the commission is reversed in the same proportion", refund.body?.commissionShareMinor === 120, String(refund.body?.commissionShareMinor));
  check("the rest of the refund is the delivery share", refund.body?.deliveryShareMinor === 300, String(refund.body?.deliveryShareMinor));

  const afterRefund = await call("GET", "/merchant/finance/balance", { token: ownerToken, expectStatus: 200 });
  check(
    "the merchant balance drops by exactly their share",
    afterRefund.body?.availableMinor === balanceBefore - 1080,
    `${balanceBefore} -> ${afterRefund.body?.availableMinor}`,
  );

  const integrityAfter = await call("GET", "/admin/finance/integrity", { token: adminToken, expectStatus: 200 });
  check("the ledger still balances after a refund", integrityAfter.body?.balanced === true, JSON.stringify(integrityAfter.body));

  const secondRefund = await call("POST", `/admin/orders/${commissioned.body.id}/refund`, {
    token: adminToken,
    body: { amountMinor: 6001 },
  });
  check("a second refund cannot exceed what is left", secondRefund.status === 400, String(secondRefund.status));

  // replay: rebuild the merchant balance from its ledger lines and compare
  const ledgerReplay = await call("GET", `/admin/finance/replay/${freshMerchantId}`, { token: adminToken, expectStatus: 200 });
  check(
    "replaying the merchant ledger from zero reproduces its balance",
    ledgerReplay.body?.matches === true,
    JSON.stringify(ledgerReplay.body),
  );

  console.log("\n17. seller documents: submit, reject with a reason, resubmit, approve");
  const myDocs = await call("GET", "/merchant/verifications", { token: ownerToken, expectStatus: 200 });
  check("the seller sees the papers asked of them", (myDocs.body ?? []).length >= 2, String((myDocs.body ?? []).length));

  const submitted = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER", {
    token: ownerToken,
    body: { value: "CR-2026-9911", documentUrl: "https://example.com/cr.pdf" },
    expectStatus: 201,
  });
  check("submitting a paper puts it in review", submitted.body?.status === "PENDING", String(submitted.body?.status));

  const rejectWithoutReason = await call("POST", `/admin/merchants/${freshMerchantId}/verifications/COMMERCIAL_REGISTER/review`, {
    token: adminToken,
    body: { decision: "REJECT" },
  });
  check("a rejection without a reason is refused", rejectWithoutReason.status === 400, String(rejectWithoutReason.status));

  const rejected = await call("POST", `/admin/merchants/${freshMerchantId}/verifications/COMMERCIAL_REGISTER/review`, {
    token: adminToken,
    body: { decision: "REJECT", note: "الصورة غير واضحة" },
    expectStatus: 201,
  });
  check("the reviewer rejects it with a reason the seller can read", rejected.body?.status === "REJECTED" && rejected.body?.note === "الصورة غير واضحة", JSON.stringify(rejected.body ?? {}));

  const resubmitted = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER", {
    token: ownerToken,
    body: { value: "CR-2026-9911", documentUrl: "https://example.com/cr-clear.pdf" },
    expectStatus: 201,
  });
  check("a corrected paper goes back into review", resubmitted.body?.status === "PENDING", String(resubmitted.body?.status));

  const approved = await call("POST", `/admin/merchants/${freshMerchantId}/verifications/COMMERCIAL_REGISTER/review`, {
    token: adminToken,
    body: { decision: "APPROVE" },
    expectStatus: 201,
  });
  check("the reviewer approves it", approved.body?.status === "APPROVED", String(approved.body?.status));

  const afterReview = await call("GET", "/admin/audit", { token: adminToken, expectStatus: 200 });
  const docActions = (afterReview.body ?? []).map((row) => row.action);
  check(
    "both decisions are in the audit trail",
    docActions.includes("SELLER_DOCUMENT_REJECTED") && docActions.includes("SELLER_DOCUMENT_APPROVED"),
    docActions.filter((a) => a.startsWith("SELLER_DOCUMENT")).join(","),
  );
  const merchantCannotReview = await call("POST", `/admin/merchants/${freshMerchantId}/verifications/COMMERCIAL_REGISTER/review`, {
    token: ownerToken,
    body: { decision: "APPROVE" },
  });
  check("a merchant cannot approve their own papers", merchantCannotReview.status === 403, String(merchantCannotReview.status));

  console.log("\n18. the store cannot open before its papers are approved");
  // the owner merchant still has other papers unapproved, so opening must fail
  const beforeOpen = await call("GET", "/merchant/settings", { token: ownerToken, expectStatus: 200 });
  const openBeforeDocs = await call("PATCH", "/merchant/settings", {
    token: ownerToken,
    body: { isOpen: true },
  });
  check(
    "opening the store with papers still missing is refused",
    openBeforeDocs.status === 400,
    `${openBeforeDocs.status} ${JSON.stringify(openBeforeDocs.body ?? {}).slice(0, 160)}`,
  );
  const afterOpen = await call("GET", "/merchant/settings", { token: ownerToken, expectStatus: 200 });
  check(
    "and the refusal leaves the setting exactly as it was",
    afterOpen.body?.isOpen === beforeOpen.body?.isOpen,
    `${beforeOpen.body?.isOpen} -> ${afterOpen.body?.isOpen}`,
  );

  // approve every remaining paper for this seller, then opening is allowed
  const allDocs = await call("GET", "/merchant/verifications", { token: ownerToken, expectStatus: 200 });
  for (const document of allDocs.body ?? []) {
    if (document.status !== "APPROVED") {
      await call("POST", "/merchant/verifications/" + document.field, {
        token: ownerToken,
        body: { value: `AUTO-${document.field}` },
      });
      await call("POST", `/admin/merchants/${freshMerchantId}/verifications/${document.field}/review`, {
        token: adminToken,
        body: { decision: "APPROVE" },
      });
    }
  }
  const openAfterDocs = await call("PATCH", "/merchant/settings", { token: ownerToken, body: { isOpen: true } });
  check("with every paper approved the store opens", openAfterDocs.status === 200, String(openAfterDocs.status));

  console.log("\n19. account protection");
  // headers a public deployment needs
  const headers = await fetch(`${BASE}/health`);
  const want = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": null,
    "cache-control": "no-store",
  };
  const missing = Object.keys(want).filter((name) => !headers.headers.get(name));
  check("the security headers are present on every response", missing.length === 0, missing.join(","));

  // lockout cannot be dodged by case or whitespace
  const target = `guard-${Date.now()}@garigo.test`;
  const role = (await call("GET", "/admin/roles", { token: adminToken, expectStatus: 200 })).body?.find((r) => r.key === "support");
  await call("POST", "/admin/staff", {
    token: adminToken,
    body: { email: target, fullName: "حساب اختبار الحماية", password: "Passw0rd!23", roleId: role?.id },
    expectStatus: 201,
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    await call("POST", "/auth/staff/login", { body: { email: target, password: "wrong-pass" } });
  }
  const withCase = await call("POST", "/auth/staff/login", { body: { email: target.toUpperCase(), password: "Passw0rd!23" } });
  const withSpace = await call("POST", "/auth/staff/login", { body: { email: `  ${target}  `, password: "Passw0rd!23" } });
  check("a locked account stays locked when the email case changes", withCase.status === 429 || withCase.status === 401, String(withCase.status));
  check("a locked account stays locked when the email has spaces", withSpace.status === 429 || withSpace.status === 401, String(withSpace.status));

  // passwords are stored hashed, never as typed
  const hashRows = await call("GET", "/admin/audit", { token: adminToken, expectStatus: 200 });
  check("the audit trail exists to read", Array.isArray(hashRows.body));

  const dbUrl = (process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL ?? "").replace(/\?.*$/, "");
  if (dbUrl) {
    const stored = execFileSync("psql", [dbUrl, "-tAc", 'SELECT "passwordHash" FROM users LIMIT 1'], { encoding: "utf8" }).trim();
    check("stored passwords are hashed, not the password itself", stored.startsWith("scrypt$"), stored.slice(0, 12));
    check("the hash is salted per account", stored.split("$").length === 3, String(stored.split("$").length));
  }

  // password rules are enforced, not advisory
  const weak = await call("POST", "/auth/register", {
    body: { phone: `+2015${String(Date.now()).slice(-8)}`, fullName: "حساب ضعيف", password: "short" },
  });
  check("a short password is refused", weak.status === 400, String(weak.status));
  const noDigit = await call("POST", "/auth/register", {
    body: { phone: `+2016${String(Date.now()).slice(-8)}`, fullName: "حساب بلا رقم", password: "onlyletters" },
  });
  check("a password without a digit is refused", noDigit.status === 400, String(noDigit.status));

  // every login attempt is recorded
  const loginAudit = (hashRows.body ?? []).map((row) => row.action);
  check("successful logins are audited", loginAudit.includes("LOGIN_SUCCEEDED"), loginAudit.filter((a) => a.startsWith("LOGIN")).slice(0, 4).join(","));
  check("failed logins are audited", loginAudit.includes("LOGIN_FAILED"), loginAudit.filter((a) => a.startsWith("LOGIN")).slice(0, 4).join(","));

  // changing a password ends the other sessions
  const victimPhone = `+2011${String(Date.now()).slice(-8)}`;
  const victim = await call("POST", "/auth/register", {
    body: { phone: victimPhone, fullName: "حساب كلمة السر", password: "Passw0rd!23" },
    expectStatus: 201,
  });
  const firstSession = victim.body?.refreshToken;
  const changed = await call("POST", "/auth/password", {
    token: victim.body?.accessToken,
    body: { currentPassword: "Passw0rd!23", newPassword: "NewPassw0rd!24" },
    expectStatus: 201,
  });
  check("the password change reports that other sessions were revoked", changed.body?.otherSessionsRevoked === true, JSON.stringify(changed.body ?? {}));
  // the access token issued before the change must die now, not in 15 minutes
  const staleAccess = await call("GET", "/orders", { token: victim.body?.accessToken });
  check(
    "the access token from before the change is refused immediately",
    staleAccess.status === 401,
    String(staleAccess.status),
  );

  const reuseOldRefresh = await call("POST", "/auth/refresh", { body: { refreshToken: firstSession } });
  check("the old refresh token no longer works", reuseOldRefresh.status === 401, String(reuseOldRefresh.status));
  const oldPassword = await call("POST", "/auth/login", { body: { phone: victimPhone, password: "Passw0rd!23" } });
  check("the old password no longer logs in", oldPassword.status === 401, String(oldPassword.status));
  const newPassword = await call("POST", "/auth/login", { body: { phone: victimPhone, password: "NewPassw0rd!24" } });
  check("the new password does", newPassword.status === 201, String(newPassword.status));

  console.log("\n20. cookie sessions for the web apps, with CSRF");
  const cookieLogin = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "+201200000001", password: "Passw0rd!23" }),
  });
  const rawCookies = cookieLogin.headers.getSetCookie?.() ?? [];
  const accessCookie = rawCookies.find((c) => c.startsWith("gari_at="));
  const csrfCookie = rawCookies.find((c) => c.startsWith("gari_csrf="));
  check("logging in sets a session cookie", Boolean(accessCookie), String(rawCookies.length));
  check("the session cookie is httpOnly", /httponly/i.test(accessCookie ?? ""), accessCookie?.split(";").slice(1).join(";") ?? "");
  check("the session cookie is SameSite", /samesite=lax/i.test(accessCookie ?? ""), accessCookie?.split(";").slice(1).join(";") ?? "");
  check("a CSRF token is set and readable by the app", Boolean(csrfCookie) && !/httponly/i.test(csrfCookie ?? ""), csrfCookie ?? "");
  const cookieHeader = [accessCookie, csrfCookie].map((c) => String(c).split(";")[0]).join("; ");
  const csrfValue = String(csrfCookie).split(";")[0].split("=")[1];

  const cookieRead = await fetch(`${BASE}/orders`, { headers: { cookie: cookieHeader } });
  check("a cookie session can read", cookieRead.status === 200, String(cookieRead.status));

  const cookieWriteNoCsrf = await fetch(`${BASE}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookieHeader },
    body: JSON.stringify({ merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" }),
  });
  check("a cookie write without the CSRF token is refused", cookieWriteNoCsrf.status === 403, String(cookieWriteNoCsrf.status));

  const cookieWriteBadCsrf = await fetch(`${BASE}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookieHeader, "x-csrf-token": "not-the-token" },
    body: JSON.stringify({ merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" }),
  });
  check("a wrong CSRF token is refused", cookieWriteBadCsrf.status === 403, String(cookieWriteBadCsrf.status));

  const bearerWrite = await fetch(`${BASE}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" }),
  });
  check("the bearer path the mobile app uses still works without a CSRF token", bearerWrite.status === 201, String(bearerWrite.status));

  const logout = await fetch(`${BASE}/auth/logout`, { method: "POST", headers: { cookie: cookieHeader } });
  const cleared = (logout.headers.getSetCookie?.() ?? []).filter((c) => /gari_at=;|gari_at=$|gari_at=;\s/.test(c) || c.startsWith("gari_at=;"));
  check("logging out clears the cookies", cleared.length > 0, String((logout.headers.getSetCookie?.() ?? []).length));

  console.log("\n21. drivers, assignment and cash on delivery");
  const driverPhone = `+2010${String(Date.now()).slice(-8)}`;
  const driver = await call("POST", "/admin/drivers", {
    token: adminToken,
    body: { fullName: "محمد المندوب", phone: driverPhone, password: "Passw0rd!23", governorateCode: 19 },
    expectStatus: 201,
  });
  check("the owner can create a driver", typeof driver.body?.id === "string", JSON.stringify(driver.body ?? {}));

  const driverLogin = await call("POST", "/auth/login", { body: { phone: driverPhone, password: "Passw0rd!23" }, expectStatus: 201 });
  const driverToken = driverLogin.body?.accessToken;
  check("a driver can sign in", typeof driverToken === "string");

  const driverList = await call("GET", "/admin/drivers", { token: adminToken, expectStatus: 200 });
  check("the owner sees drivers with what they owe", Array.isArray(driverList.body) && driverList.body.some((d) => d.id === driver.body.id), String((driverList.body ?? []).length));

  // assignment only for an accepted order
  const freshOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" },
    headers: { "idempotency-key": `smoke-driver-${Date.now()}` },
    expectStatus: 201,
  });
  const assignBeforeAccept = await call("POST", `/admin/orders/${freshOrder.body.id}/assign`, {
    token: adminToken,
    body: { driverId: driver.body.id },
  });
  check("an order the merchant has not accepted cannot be assigned", assignBeforeAccept.status === 400, String(assignBeforeAccept.status));

  await call("PATCH", `/merchant/orders/${freshOrder.body.id}/status`, { token: ownerToken, body: { status: "CONFIRMED" }, expectStatus: 200 });
  const assigned = await call("POST", `/admin/orders/${freshOrder.body.id}/assign`, {
    token: adminToken,
    body: { driverId: driver.body.id },
    expectStatus: 201,
  });
  check("an accepted order can be assigned", assigned.body?.status === "ASSIGNED", String(assigned.body?.status));
  const assignedTwice = await call("POST", `/admin/orders/${freshOrder.body.id}/assign`, {
    token: adminToken,
    body: { driverId: driver.body.id },
  });
  check("the same order cannot be assigned twice", assignedTwice.status === 409, String(assignedTwice.status));

  // the customer sees who is coming
  const customerView = await call("GET", `/orders/${freshOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  check(
    "the customer sees the driver's name and phone once assigned",
    customerView.body?.driver?.fullName === "محمد المندوب" && customerView.body?.driver?.phone === driverPhone,
    JSON.stringify(customerView.body?.driver ?? null),
  );

  // the driver's own view
  const myWork = await call("GET", "/driver/deliveries", { token: driverToken, expectStatus: 200 });
  check("the driver sees the assigned delivery with the amount to collect", (myWork.body?.deliveries ?? []).length >= 1, String((myWork.body?.deliveries ?? []).length));

  const deliverBeforePickup = await call("POST", `/driver/deliveries/${freshOrder.body.id}/deliver`, { token: driverToken });
  check("an order cannot be delivered before pickup", deliverBeforePickup.status === 400, String(deliverBeforePickup.status));

  const pickup = await call("POST", `/driver/deliveries/${freshOrder.body.id}/pickup`, { token: driverToken, expectStatus: 201 });
  check("the driver marks it picked up", pickup.body?.status === "PICKED_UP", String(pickup.body?.status));
  const delivered = await call("POST", `/driver/deliveries/${freshOrder.body.id}/deliver`, { token: driverToken, expectStatus: 201 });
  check("then delivered, and the cash is recorded against the driver", delivered.body?.outstandingMinor === delivered.body?.cashCollectedMinor, JSON.stringify(delivered.body ?? {}));
  const deliveredTwice = await call("POST", `/driver/deliveries/${freshOrder.body.id}/deliver`, { token: driverToken });
  check("the same delivery cannot be marked delivered twice", deliveredTwice.status === 409, String(deliveredTwice.status));
  const orderAfterDelivery = await call("GET", `/orders/${freshOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  check(
    "the order itself is delivered, so the customer's tracking moves",
    orderAfterDelivery.body?.status === "DELIVERED",
    String(orderAfterDelivery.body?.status),
  );
  check(
    "and a cash order delivered by a driver is marked paid",
    orderAfterDelivery.body?.paymentStatus === "PAID",
    String(orderAfterDelivery.body?.paymentStatus),
  );

  // a second delivery, so the cash test has two orders to work with
  const secondOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 2 }], paymentMethod: "CASH_ON_DELIVERY" },
    headers: { "idempotency-key": `smoke-driver2-${Date.now()}` },
    expectStatus: 201,
  });
  await call("PATCH", `/merchant/orders/${secondOrder.body.id}/status`, { token: ownerToken, body: { status: "CONFIRMED" }, expectStatus: 200 });
  await call("POST", `/admin/orders/${secondOrder.body.id}/assign`, { token: adminToken, body: { driverId: driver.body.id }, expectStatus: 201 });
  await call("POST", `/driver/deliveries/${secondOrder.body.id}/pickup`, { token: driverToken, expectStatus: 201 });
  const secondDelivered = await call("POST", `/driver/deliveries/${secondOrder.body.id}/deliver`, { token: driverToken, expectStatus: 201 });

  const firstCash = delivered.body?.cashCollectedMinor;
  const secondCash = secondDelivered.body?.cashCollectedMinor;
  check("both deliveries put cash in the driver's hands", (secondDelivered.body?.outstandingMinor ?? 0) === firstCash + secondCash, `${secondDelivered.body?.outstandingMinor} vs ${firstCash}+${secondCash}`);

  const cashIn = await call("POST", `/admin/drivers/${driver.body.id}/cash-in`, {
    token: adminToken,
    body: { amountMinor: firstCash, note: "تسليم نقدية أول" },
    expectStatus: 201,
  });
  check(
    "handing in the first order leaves exactly the second outstanding",
    cashIn.body?.outstandingMinor === secondCash,
    `${cashIn.body?.outstandingMinor} vs ${secondCash}`,
  );
  const overCash = await call("POST", `/admin/drivers/${driver.body.id}/cash-in`, {
    token: adminToken,
    body: { amountMinor: secondCash + 1 },
  });
  check("a driver cannot hand in more than they owe", overCash.status === 400, String(overCash.status));

  // a deactivated driver cannot be assigned
  await call("PATCH", `/admin/drivers/${driver.body.id}`, { token: adminToken, body: { isActive: false }, expectStatus: 200 });
  const thirdOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" },
    headers: { "idempotency-key": `smoke-driver3-${Date.now()}` },
    expectStatus: 201,
  });
  await call("PATCH", `/merchant/orders/${thirdOrder.body.id}/status`, { token: ownerToken, body: { status: "CONFIRMED" }, expectStatus: 200 });
  const assignDeactivated = await call("POST", `/admin/orders/${thirdOrder.body.id}/assign`, {
    token: adminToken,
    body: { driverId: driver.body.id },
  });
  check("a deactivated driver cannot be assigned", assignDeactivated.status === 400, String(assignDeactivated.status));
  const driverAfterOff = await call("GET", "/driver/deliveries", { token: driverToken });
  check("a deactivated driver cannot act on deliveries", driverAfterOff.status === 403 || driverAfterOff.status === 401 || driverAfterOff.status === 400, String(driverAfterOff.status));

  console.log("\n22. card payments behind a flag");
  // verify.sh starts a second API with the flag off. Nothing about the cash
  // flow may depend on it, and no card order may slip through.
  const OFF = (process.env.API_OFF ?? "").replace(/\/$/, "");
  if (OFF) {
    const offCard = await call("POST", "/orders", {
      base: OFF,
      token: customerToken,
      body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "KASHIER_CARD" },
      headers: { "idempotency-key": `off-card-${Date.now()}` },
    });
    check("with the flag off a card order is refused", offCard.status === 400, String(offCard.status));
    check("and the refusal says the switch is off", String(offCard.body?.message ?? "").includes("switched off"), String(offCard.body?.message));

    const offCash = await call("POST", "/orders", {
      base: OFF,
      token: customerToken,
      body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 1 }], paymentMethod: "CASH_ON_DELIVERY" },
      headers: { "idempotency-key": `off-cash-${Date.now()}` },
      expectStatus: 201,
    });
    check("with the flag off a cash order is untouched", offCash.body?.paymentMethod === "CASH_ON_DELIVERY", JSON.stringify(offCash.body?.paymentMethod));

    const offHook = await call("POST", "/webhooks/kashier", {
      base: OFF,
      body: { merchantOrderId: offCash.body.code, transactionId: `tx-off-${Date.now()}`, status: "SUCCESS", timestamp: String(Math.floor(Date.now() / 1000)) },
    });
    check("with no gateway configured the webhook refuses to run", offHook.status === 503, String(offHook.status));
  } else {
    console.log("  (skipped: API_OFF not set, so only the enabled path runs)");
  }

  // the payment fee rule: card only, never cash. Clear the rate sheet of
  // payment rules first, so this is a test of one rule and not of whichever
  // payment rule an earlier section happened to leave enabled.
  const sheet = await call("GET", "/admin/fee-rules", { token: adminToken, expectStatus: 200 });
  const paymentKind = (sheet.body?.kinds ?? []).find((k) => k.kind === "PAYMENT_FEE");
  for (const rule of paymentKind?.rules ?? []) {
    if (rule.isEnabled) {
      await call("PATCH", `/admin/fee-rules/${rule.id}`, { token: adminToken, body: { isEnabled: false }, expectStatus: 200 });
    }
  }
  await call("POST", "/admin/fee-rules", {
    token: adminToken,
    body: { kind: "PAYMENT_FEE", labelAr: "رسوم الدفع الإلكتروني", rateBps: 150, borneBy: "CUSTOMER", appliesTo: "GOODS", isEnabled: true },
    expectStatus: 201,
  });
  const cardQuote = await call("POST", "/orders/quote", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 2 }], paymentMethod: "KASHIER_CARD" },
    expectStatus: 201,
  });
  const cashQuote = await call("POST", "/orders/quote", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 2 }], paymentMethod: "CASH_ON_DELIVERY" },
    expectStatus: 201,
  });
  const cardPaymentLine = (cardQuote.body?.lines ?? []).find((line) => line.kind === "PAYMENT_FEE");
  const cashPaymentLine = (cashQuote.body?.lines ?? []).find((line) => line.kind === "PAYMENT_FEE");
  check("a card order carries the payment fee", Boolean(cardPaymentLine), JSON.stringify(cardQuote.body?.lines ?? []));
  check("a cash order carries no payment fee", cashPaymentLine === undefined, JSON.stringify(cashPaymentLine ?? null));
  check(
    "the fee is the configured rate on the goods",
    cardPaymentLine?.amountMinor === 75,
    String(cardPaymentLine?.amountMinor),
  );
  check(
    "and it reaches the customer's total on a card order only",
    (cardQuote.body?.customerTotalMinor ?? 0) === (cashQuote.body?.customerTotalMinor ?? 0) + 75,
    `${cardQuote.body?.customerTotalMinor} vs ${cashQuote.body?.customerTotalMinor}`,
  );

  // a real card order, paid by a signed callback
  const cardOrder = await call("POST", "/orders", {
    token: customerToken,
    body: { merchantSlug: "sohag-fresh-market", addressId, items: [{ productId: tomatoes.id, quantity: 2 }], paymentMethod: "KASHIER_CARD" },
    headers: { "idempotency-key": `card-${Date.now()}` },
    expectStatus: 201,
  });
  check("with the flag on a card order is accepted", cardOrder.body?.paymentStatus === "PENDING", JSON.stringify(cardOrder.body?.paymentStatus));

  const adminSees = await call("GET", "/admin/orders", { token: adminToken, expectStatus: 200 });
  const merchantSees = await call("GET", "/merchant/orders", { token: ownerToken, expectStatus: 200 });
  const customerSees = await call("GET", `/orders/${cardOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  const sameState = (rows) => (Array.isArray(rows) ? rows.find((r) => r.id === cardOrder.body.id)?.paymentStatus : undefined);
  check("customer, merchant and admin see the same payment state before paying",
    customerSees.body?.paymentStatus === "PENDING" && sameState(adminSees.body) === "PENDING" && sameState(merchantSees.body) === "PENDING",
    `${customerSees.body?.paymentStatus} / ${sameState(adminSees.body)} / ${sameState(merchantSees.body)}`);

  const payPayload = {
    merchantOrderId: cardOrder.body.code,
    transactionId: `tx-card-${Date.now()}`,
    status: "SUCCESS",
    amount: (cardOrder.body.totalMinor / 100).toFixed(2),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const badSignature = await call("POST", "/webhooks/kashier", { body: { ...payPayload, signature: "deadbeef" } });
  check("a wrongly signed payment callback is rejected", badSignature.status === 401, String(badSignature.status));

  const unknownOrder = await call("POST", "/webhooks/kashier", {
    body: { ...payPayload, merchantOrderId: "GG-DOES-NOT-EXIST", timestamp: String(Math.floor(Date.now() / 1000)), signature: sign({ ...payPayload, merchantOrderId: "GG-DOES-NOT-EXIST" }) },
  });
  check("a callback for an order that does not exist is rejected", unknownOrder.status === 404, String(unknownOrder.status));

  const cardPaid = await call("POST", "/webhooks/kashier", { body: { ...payPayload, signature: sign(payPayload) }, expectStatus: 200 });
  check("the signed callback is processed", cardPaid.body?.status === "processed", JSON.stringify(cardPaid.body));
  const afterPay = await call("GET", `/orders/${cardOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  check("the customer sees the order paid", afterPay.body?.paymentStatus === "PAID", String(afterPay.body?.paymentStatus));

  const payAgain = await call("POST", "/webhooks/kashier", { body: { ...payPayload, signature: sign(payPayload) }, expectStatus: 200 });
  check("the same delivery twice does not credit twice", payAgain.body?.status === "duplicate", JSON.stringify(payAgain.body));

  // deliver it, refund it, then send a fresh paid event
  for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"]) {
    await call("PATCH", `/merchant/orders/${cardOrder.body.id}/status`, { token: ownerToken, body: { status }, expectStatus: 200 });
  }
  const cardRefunded = await call("POST", `/admin/orders/${cardOrder.body.id}/refund`, {
    token: adminToken,
    body: { amountMinor: cardOrder.body.totalMinor, reason: "طلب العميل استرجاع المبلغ" },
    expectStatus: 201,
  });
  check("the refund was recorded", typeof cardRefunded.body?.refundId === "string" || cardRefunded.status === 201, JSON.stringify(cardRefunded.body ?? {}).slice(0, 120));
  const cardAfterRefund = await call("GET", `/orders/${cardOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  check("a full refund moves the payment to refunded", cardAfterRefund.body?.paymentStatus === "REFUNDED", String(cardAfterRefund.body?.paymentStatus));

  const latePayload = { ...payPayload, transactionId: `tx-late-${Date.now()}`, timestamp: String(Math.floor(Date.now() / 1000)) };
  const late = await call("POST", "/webhooks/kashier", { body: { ...latePayload, signature: sign(latePayload) }, expectStatus: 200 });
  check("a paid event after the refund is refused, not applied", late.body?.status === "ignored", JSON.stringify(late.body));
  const stillRefunded = await call("GET", `/orders/${cardOrder.body.id}`, { token: customerToken, expectStatus: 200 });
  check("the order stays refunded", stillRefunded.body?.paymentStatus === "REFUNDED", String(stillRefunded.body?.paymentStatus));
  const ledgerAfterLate = await call("GET", "/admin/finance/integrity", { token: adminToken, expectStatus: 200 });
  check("the ledger still balances after the ignored event", ledgerAfterLate.body?.balanced === true, JSON.stringify(ledgerAfterLate.body));

  console.log("\n23. seller documents as uploaded files");
  const merchantMe = await call("GET", "/merchant/me", { token: ownerToken, expectStatus: 200 });
  const merchantId = merchantMe.body?.id;
  check("the merchant id resolves for the reviewer's route", typeof merchantId === "string", String(merchantId));

  const pdfBytes = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2048, 0x20), Buffer.from("\n%%EOF\n")]);

  const wrongType = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER/file", {
    token: ownerToken,
    raw: Buffer.from("just some text"),
    headers: { "content-type": "text/plain" },
  });
  check("a file of the wrong type is refused", wrongType.status === 400, String(wrongType.status));
  check("and the refusal names what is accepted", String(wrongType.body?.message ?? "").includes("PDF"), String(wrongType.body?.message));

  const tooBig = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER/file", {
    token: ownerToken,
    raw: Buffer.alloc(5 * 1024 * 1024 + 1, 0x41),
    headers: { "content-type": "application/pdf" },
  });
  check("an oversized file is refused", tooBig.status === 413, String(tooBig.status));

  const emptyFile = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER/file", {
    token: ownerToken,
    raw: Buffer.alloc(0),
    headers: { "content-type": "application/pdf" },
  });
  check("an empty file is refused", emptyFile.status === 400, String(emptyFile.status));

  const uploaded = await call("POST", "/merchant/verifications/COMMERCIAL_REGISTER/file", {
    token: ownerToken,
    raw: pdfBytes,
    headers: { "content-type": "application/pdf", "x-file-name": encodeURIComponent("السجل-التجاري.pdf") },
    expectStatus: 201,
  });
  check(
    "the name the seller's own file had is kept, so the row can say which file it is",
    uploaded.body?.fileName === "السجل-التجاري.pdf",
    String(uploaded.body?.fileName),
  );
  check("a PDF is accepted and the row records where it is", typeof uploaded.body?.filePath === "string" && uploaded.body?.fileMime === "application/pdf", JSON.stringify(uploaded.body ?? {}));
  check("the recorded size is the size that arrived", uploaded.body?.fileSizeBytes === pdfBytes.byteLength, `${uploaded.body?.fileSizeBytes} vs ${pdfBytes.byteLength}`);

  const listed = await call("GET", "/merchant/verifications", { token: ownerToken, expectStatus: 200 });
  const listedDoc = (listed.body ?? []).find((row) => row.field === "COMMERCIAL_REGISTER");
  check("the seller's own list shows the document as a file", listedDoc?.hasFile === true && listedDoc?.status === "PENDING", JSON.stringify(listedDoc ?? {}));
  check("and the list carries the file's name back", listedDoc?.fileName === "السجل-التجاري.pdf", String(listedDoc?.fileName));

  // a name that tries to walk out of the uploads directory is cut to its base
  const traversal = await call("POST", "/merchant/verifications/BUSINESS_LICENSE/file", {
    token: ownerToken,
    raw: pdfBytes,
    headers: { "content-type": "application/pdf", "x-file-name": encodeURIComponent("../../etc/evil.pdf") },
    expectStatus: 201,
  });
  check("a file name cannot carry a path with it", traversal.body?.fileName === "evil.pdf", String(traversal.body?.fileName));
  check(
    "and the stored path is relative, with no way out of the documents directory",
    /^sellers\/[A-Za-z0-9]+\/[A-Za-z0-9-]+\.pdf$/.test(String(traversal.body?.filePath ?? "")),
    String(traversal.body?.filePath),
  );

  const download = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  const downloaded = Buffer.from(await download.arrayBuffer());
  check("the seller can read the file back", download.status === 200 && downloaded.equals(pdfBytes), `${download.status} ${downloaded.byteLength} vs ${pdfBytes.byteLength}`);
  check("and it comes back as the type it went in as", download.headers.get("content-type") === "application/pdf", String(download.headers.get("content-type")));

  const reviewerList = await call("GET", `/admin/merchants/${merchantId}/verifications`, { token: adminToken, expectStatus: 200 });
  const reviewerDoc = (reviewerList.body ?? []).find((row) => row.field === "COMMERCIAL_REGISTER");
  check("the reviewer sees the document as a file, not a link", reviewerDoc?.hasFile === true && reviewerDoc?.documentUrl === null, JSON.stringify(reviewerDoc ?? {}));

  const reviewerDownload = await fetch(`${BASE}/admin/merchants/${merchantId}/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  const reviewerBytes = Buffer.from(await reviewerDownload.arrayBuffer());
  check("the reviewer opens the file itself", reviewerDownload.status === 200 && reviewerBytes.equals(pdfBytes), String(reviewerDownload.status));

  const anonFile = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`);
  check("the file is not readable without a session", anonFile.status === 401, String(anonFile.status));

  // The security gate: the stored path must not be a URL. These are the checks
  // that fail if a static directory is ever mounted again.
  const storedPath = String(uploaded.body?.filePath ?? "");
  const servedVariants = [
    `/uploads/${storedPath}`,
    `/uploads/uploads/${storedPath}`,
    `/public/uploads/${storedPath}`,
    `/media/${storedPath}`,
    `/media/products/${storedPath}`,
  ];
  const leakStatuses = [];
  for (const variant of servedVariants) {
    const res = await fetch(`${BASE}${variant}`);
    leakStatuses.push(`${variant.split("/")[1]}:${res.status}`);
    check(`the stored file is not served at ${variant}`, res.status === 404, String(res.status));
  }

  // another seller must not reach this seller's document
  const otherLogin = await call("POST", "/auth/login", { body: { phone: "+201000000002", password: "Passw0rd!23" }, expectStatus: 201 });
  const otherDownload = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${otherLogin.body?.accessToken}` },
  });
  check("another seller gets nothing", otherDownload.status === 404, String(otherDownload.status));

  // a customer session must not reach it either
  const customerDownload = await fetch(`${BASE}/merchant/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${customerToken}` },
  });
  check("a customer session gets nothing", customerDownload.status === 403 || customerDownload.status === 401, String(customerDownload.status));

  // an unknown field, and a document that was sent as a link, have no file
  const unknownField = await fetch(`${BASE}/merchant/verifications/NO_SUCH_FIELD/file`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check("an unknown document has no file", unknownField.status === 400 || unknownField.status === 404, String(unknownField.status));
  const linkDocument = await fetch(`${BASE}/merchant/verifications/TAX_CARD/file`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check("a document sent as a link has no file to stream", linkDocument.status === 404, String(linkDocument.status));

  // the reviewer's route is the same gate from the other side
  const reviewerUnknownMerchant = await fetch(`${BASE}/admin/merchants/no-such-merchant/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  check("the reviewer's route gives nothing for an unknown merchant", reviewerUnknownMerchant.status === 404, String(reviewerUnknownMerchant.status));
  const merchantAsReviewer = await fetch(`${BASE}/admin/merchants/${merchantId}/verifications/COMMERCIAL_REGISTER/file`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check("a seller cannot use the reviewer's route", merchantAsReviewer.status === 403, String(merchantAsReviewer.status));

  // the link stays available as the alternative, and does not claim to be a file
  await call("POST", "/merchant/verifications/TAX_CARD", {
    token: ownerToken,
    body: { documentUrl: "https://example.test/tax-card.pdf" },
    expectStatus: 201,
  });
  const linkOnly = await call("GET", "/merchant/verifications", { token: ownerToken, expectStatus: 200 });
  const taxRow = (linkOnly.body ?? []).find((row) => row.field === "TAX_CARD");
  check("a document sent as a link still works and has no file", taxRow?.documentUrl === "https://example.test/tax-card.pdf" && taxRow?.hasFile === false, JSON.stringify(taxRow ?? {}));

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("\nsmoke test crashed:", error);
  process.exitCode = 1;
});
