import { createHash, createHmac, timingSafeEqual } from "node:crypto";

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
export const UNSIGNED_FIELDS = ["signature", "mode"] as const;

export type KashierPayload = Record<string, string | number | boolean | null | undefined>;

/**
 * Deterministic canonical form: drop the signature fields, drop empty values,
 * sort keys, join as key=value with "&". Nested objects are not part of
 * Kashier's callback format and are rejected rather than silently flattened.
 */
export function canonicalPayload(payload: KashierPayload): string {
  const entries: string[] = [];
  for (const key of Object.keys(payload).sort()) {
    if ((UNSIGNED_FIELDS as readonly string[]).includes(key)) continue;
    const value = payload[key];
    if (value === null || value === undefined || value === "") continue;
    if (typeof value === "object") {
      throw new Error(`kashier payload field "${key}" must be scalar`);
    }
    entries.push(`${key}=${String(value)}`);
  }
  return entries.join("&");
}

export function signPayload(payload: KashierPayload, secret: string): string {
  return createHmac("sha256", secret).update(canonicalPayload(payload), "utf8").digest("hex");
}

export interface VerifyResult {
  ok: boolean;
  reason?:
    | "missing_signature"
    | "missing_secret"
    | "signature_mismatch"
    | "stale_timestamp"
    | "malformed_payload";
}

/**
 * Constant-time signature check. Never compare signatures with `===`.
 */
export function verifySignature(
  payload: KashierPayload,
  secret: string,
  opts: { nowSeconds?: number; maxSkewSeconds?: number } = {},
): VerifyResult {
  const provided = payload["signature"];
  if (typeof provided !== "string" || provided.length === 0) {
    return { ok: false, reason: "missing_signature" };
  }
  if (!secret) return { ok: false, reason: "missing_secret" };

  let expected: string;
  try {
    expected = signPayload(payload, secret);
  } catch {
    return { ok: false, reason: "malformed_payload" };
  }

  const a = Buffer.from(expected.toLowerCase(), "utf8");
  const b = Buffer.from(provided.toLowerCase(), "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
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

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/**
 * Deduplication key for an inbound event. Kashier retries the same event, so
 * the identity is (event id if present) plus a hash of the signed body: two
 * deliveries of the same event collapse to one row, and a re-signed but
 * different body does not.
 */
export function eventFingerprint(payload: KashierPayload): string {
  const eventId = String(payload["eventId"] ?? payload["transactionId"] ?? payload["merchantOrderId"] ?? "");
  return sha256Hex(`${eventId}|${canonicalPayload(payload)}`);
}

/** Which of our orders a callback refers to. */
export function extractMerchantOrderId(payload: KashierPayload): string | null {
  const raw = payload["merchantOrderId"] ?? payload["orderId"] ?? payload["merchant_order_id"];
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim();
  return value.length > 0 ? value : null;
}

/** Kashier's status strings mapped to our own vocabulary. */
export function mapKashierStatus(raw: unknown): "PAID" | "FAILED" | "CANCELLED" | "PENDING" | "UNKNOWN" {
  const value = String(raw ?? "").toUpperCase();
  if (["SUCCESS", "SUCCESSFUL", "PAID", "CAPTURED"].includes(value)) return "PAID";
  if (["FAILED", "FAILURE", "DECLINED", "ERROR"].includes(value)) return "FAILED";
  if (["CANCELLED", "CANCELED", "VOID"].includes(value)) return "CANCELLED";
  if (["PENDING", "AUTHORIZED", "NEW"].includes(value)) return "PENDING";
  return "UNKNOWN";
}
