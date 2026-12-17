import { BadRequestException } from "@nestjs/common";

/**
 * Small explicit validators. The API takes money and addresses from the
 * public internet, so every field is checked here rather than trusted from
 * the client.
 */
export function requireString(value: unknown, field: string, opts: { min?: number; max?: number } = {}): string {
  const { min = 1, max = 500 } = opts;
  if (typeof value !== "string") throw new BadRequestException(`${field} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length < min) throw new BadRequestException(`${field} is too short`);
  if (trimmed.length > max) throw new BadRequestException(`${field} is too long`);
  return trimmed;
}

export function optionalString(value: unknown, field: string, max = 500): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return requireString(value, field, { max });
}

/** Egyptian mobile numbers: +20 1[0125] xxxxxxxx, or local 01xxxxxxxxx. */
export function requireEgyptianPhone(value: unknown, field = "phone"): string {
  const raw = requireString(value, field, { max: 20 }).replace(/[\s-]/g, "");
  const normalized = raw.startsWith("+20")
    ? raw
    : raw.startsWith("0020")
      ? `+20${raw.slice(4)}`
      : raw.startsWith("0")
        ? `+20${raw.slice(1)}`
        : raw;
  if (!/^\+201[0125]\d{8}$/.test(normalized)) {
    throw new BadRequestException(`${field} must be an Egyptian mobile number`);
  }
  return normalized;
}

export function requirePassword(value: unknown): string {
  const password = requireString(value, "password", { min: 8, max: 128 });
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new BadRequestException("password must contain a letter and a digit");
  }
  return password;
}

export function requireInt(value: unknown, field: string, opts: { min?: number; max?: number } = {}): number {
  const { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = opts;
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n)) {
    throw new BadRequestException(`${field} must be an integer`);
  }
  if (n < min || n > max) throw new BadRequestException(`${field} is out of range`);
  return n;
}

export function requireMinor(value: unknown, field: string): bigint {
  const n = requireInt(value, field, { min: 0 });
  if (!Number.isSafeInteger(n)) throw new BadRequestException(`${field} is too large`);
  return BigInt(n);
}

export function requireEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  const s = requireString(value, field, { max: 60 });
  if (!(allowed as readonly string[]).includes(s)) {
    throw new BadRequestException(`${field} must be one of: ${allowed.join(", ")}`);
  }
  return s as T;
}
