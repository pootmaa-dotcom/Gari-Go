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
export declare const UNSIGNED_FIELDS: readonly ["signature", "mode"];
export type KashierPayload = Record<string, string | number | boolean | null | undefined>;
/**
 * Deterministic canonical form: drop the signature fields, drop empty values,
 * sort keys, join as key=value with "&". Nested objects are not part of
 * Kashier's callback format and are rejected rather than silently flattened.
 */
export declare function canonicalPayload(payload: KashierPayload): string;
export declare function signPayload(payload: KashierPayload, secret: string): string;
export interface VerifyResult {
    ok: boolean;
    reason?: "missing_signature" | "missing_secret" | "signature_mismatch" | "stale_timestamp" | "malformed_payload";
}
/**
 * Constant-time signature check. Never compare signatures with `===`.
 */
export declare function verifySignature(payload: KashierPayload, secret: string, opts?: {
    nowSeconds?: number;
    maxSkewSeconds?: number;
}): VerifyResult;
export declare function sha256Hex(input: string): string;
/**
 * Deduplication key for an inbound event. Kashier retries the same event, so
 * the identity is (event id if present) plus a hash of the signed body: two
 * deliveries of the same event collapse to one row, and a re-signed but
 * different body does not.
 */
export declare function eventFingerprint(payload: KashierPayload): string;
/** Which of our orders a callback refers to. */
export declare function extractMerchantOrderId(payload: KashierPayload): string | null;
/** Kashier's status strings mapped to our own vocabulary. */
export declare function mapKashierStatus(raw: unknown): "PAID" | "FAILED" | "CANCELLED" | "PENDING" | "UNKNOWN";
//# sourceMappingURL=kashier.d.ts.map