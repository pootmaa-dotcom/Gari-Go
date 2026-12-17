/** Response mappers: database types out, JSON-safe types in. */

export function money(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  // Raw SQL aggregates come back as numeric, which Prisma hands over as a
  // Decimal or a string.
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function decimal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  const n = Number(String(value));
  return Number.isFinite(n) ? n : null;
}

export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}
