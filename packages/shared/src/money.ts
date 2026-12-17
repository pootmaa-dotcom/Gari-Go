/**
 * Money is always an integer number of minor units (piastres for EGP).
 * Never use floats for money: 0.1 + 0.2 !== 0.3 and a marketplace cannot
 * afford that. Every amount in the database is BIGINT piastres.
 */
export const CURRENCY = "EGP" as const;
export type CurrencyCode = typeof CURRENCY;
export type Minor = number; // integer piastres

export const MINOR_PER_UNIT = 100;

export function assertMinor(value: number, label = "amount"): Minor {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be an integer number of piastres, got ${value}`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} is outside the safe integer range: ${value}`);
  }
  return value;
}

export function toMinor(major: number): Minor {
  return assertMinor(Math.round(major * MINOR_PER_UNIT));
}

export function toMajor(minor: Minor): number {
  return assertMinor(minor) / MINOR_PER_UNIT;
}

/** "1,234.50 EGP" */
export function formatEGP(minor: Minor, opts: { withCurrency?: boolean } = {}): string {
  const { withCurrency = true } = opts;
  const major = toMajor(minor);
  const formatted = new Intl.NumberFormat("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
  return withCurrency ? `${formatted} EGP` : formatted;
}

/** Arabic-friendly amount without relying on ICU locale data being present. */
export function formatEGPAr(minor: Minor): string {
  const major = toMajor(minor);
  const [whole, frac] = major.toFixed(2).split(".");
  const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${frac} ج.م`;
}

export function sumMinor(values: Minor[]): Minor {
  return values.reduce((acc, v) => acc + assertMinor(v), 0);
}

/** Apply a basis-points rate (10000 bps = 100%) and round half up. */
export function applyBps(amount: Minor, bps: number): Minor {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
    throw new Error(`rate must be integer basis points 0..10000, got ${bps}`);
  }
  return Math.round((assertMinor(amount) * bps) / 10000);
}

export function bpsToPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}
