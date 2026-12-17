/**
 * Money is always an integer number of minor units (piastres for EGP).
 * Never use floats for money: 0.1 + 0.2 !== 0.3 and a marketplace cannot
 * afford that. Every amount in the database is BIGINT piastres.
 */
export declare const CURRENCY: "EGP";
export type CurrencyCode = typeof CURRENCY;
export type Minor = number;
export declare const MINOR_PER_UNIT = 100;
export declare function assertMinor(value: number, label?: string): Minor;
export declare function toMinor(major: number): Minor;
export declare function toMajor(minor: Minor): number;
/** "1,234.50 EGP" */
export declare function formatEGP(minor: Minor, opts?: {
    withCurrency?: boolean;
}): string;
/** Arabic-friendly amount without relying on ICU locale data being present. */
export declare function formatEGPAr(minor: Minor): string;
export declare function sumMinor(values: Minor[]): Minor;
/** Apply a basis-points rate (10000 bps = 100%) and round half up. */
export declare function applyBps(amount: Minor, bps: number): Minor;
export declare function bpsToPercent(bps: number): string;
//# sourceMappingURL=money.d.ts.map