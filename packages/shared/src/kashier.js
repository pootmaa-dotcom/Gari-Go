"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNSIGNED_FIELDS = void 0;
exports.canonicalPayload = canonicalPayload;
exports.signPayload = signPayload;
exports.verifySignature = verifySignature;
exports.sha256Hex = sha256Hex;
exports.eventFingerprint = eventFingerprint;
exports.extractMerchantOrderId = extractMerchantOrderId;
exports.mapKashierStatus = mapKashierStatus;
const node_crypto_1 = require("node:crypto");
/**
 * Kashier webhook primitives. Phase 0 = verification and replay protection
 * only, no live calls and no credentials.
 *
 * IMPORTANT: the exact canonical string Kashier signs is set by Kashier's
 * current documentation and can differ per account setup. This module keeps
 * that in ONE function (`canonicalPayload`) so it can be confirmed against a
 * real sandbox event before go-live. See docs/05-payments-kashier.md.
 */
/** Fields that are part of the envelope, never part of the signed payload. */
exports.UNSIGNED_FIELDS = ["signature", "mode"];
/**
 * Deterministic canonical form: drop the signature fields, drop empty values,
 * sort keys, join as key=value with "&". Nested objects are not part of
 * Kashier's callback format and are rejected rather than silently flattened.
 */
function canonicalPayload(payload) {
    const entries = [];
    for (const key of Object.keys(payload).sort()) {
        if (exports.UNSIGNED_FIELDS.includes(key))
            continue;
        const value = payload[key];
        if (value === null || value === undefined || value === "")
            continue;
        if (typeof value === "object") {
            throw new Error(`kashier payload field "${key}" must be scalar`);
        }
        entries.push(`${key}=${String(value)}`);
    }
    return entries.join("&");
}
function signPayload(payload, secret) {
    return (0, node_crypto_1.createHmac)("sha256", secret).update(canonicalPayload(payload), "utf8").digest("hex");
}
/**
 * Constant-time signature check. Never compare signatures with `===`.
 */
function verifySignature(payload, secret, opts = {}) {
    const provided = payload["signature"];
    if (typeof provided !== "string" || provided.length === 0) {
        return { ok: false, reason: "missing_signature" };
    }
    if (!secret)
        return { ok: false, reason: "missing_secret" };
    let expected;
    try {
        expected = signPayload(payload, secret);
    }
    catch {
        return { ok: false, reason: "malformed_payload" };
    }
    const a = Buffer.from(expected.toLowerCase(), "utf8");
    const b = Buffer.from(provided.toLowerCase(), "utf8");
    if (a.length !== b.length || !(0, node_crypto_1.timingSafeEqual)(a, b)) {
        return { ok: false, reason: "signature_mismatch" };
    }
    const { nowSeconds = Math.floor(Date.now() / 1000), maxSkewSeconds = 300 } = opts;
    const ts = Number(payload["timestamp"] ?? payload["creationDate"] ?? 0);
    if (Number.isFinite(ts) && ts > 0) {
        // Kashier sends milliseconds in some payloads, seconds in others.
        const seconds = ts > 1e12 ? Math.floor(ts / 1000) : ts;
        if (Math.abs(nowSeconds - seconds) > maxSkewSeconds) {
            return { ok: false, reason: "stale_timestamp" };
        }
    }
    return { ok: true };
}
function sha256Hex(input) {
    return (0, node_crypto_1.createHash)("sha256").update(input, "utf8").digest("hex");
}
/**
 * Deduplication key for an inbound event. Kashier retries the same event, so
 * the identity is (event id if present) plus a hash of the signed body: two
 * deliveries of the same event collapse to one row, and a re-signed but
 * different body does not.
 */
function eventFingerprint(payload) {
    const eventId = String(payload["eventId"] ?? payload["transactionId"] ?? payload["merchantOrderId"] ?? "");
    return sha256Hex(`${eventId}|${canonicalPayload(payload)}`);
}
/** Which of our orders a callback refers to. */
function extractMerchantOrderId(payload) {
    const raw = payload["merchantOrderId"] ?? payload["orderId"] ?? payload["merchant_order_id"];
    if (raw === null || raw === undefined)
        return null;
    const value = String(raw).trim();
    return value.length > 0 ? value : null;
}
/** Kashier's status strings mapped to our own vocabulary. */
function mapKashierStatus(raw) {
    const value = String(raw ?? "").toUpperCase();
    if (["SUCCESS", "SUCCESSFUL", "PAID", "CAPTURED"].includes(value))
        return "PAID";
    if (["FAILED", "FAILURE", "DECLINED", "ERROR"].includes(value))
        return "FAILED";
    if (["CANCELLED", "CANCELED", "VOID"].includes(value))
        return "CANCELLED";
    if (["PENDING", "AUTHORIZED", "NEW"].includes(value))
        return "PENDING";
    return "UNKNOWN";
}
//# sourceMappingURL=kashier.js.map