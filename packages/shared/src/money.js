"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MINOR_PER_UNIT = exports.CURRENCY = void 0;
exports.assertMinor = assertMinor;
exports.toMinor = toMinor;
exports.toMajor = toMajor;
exports.formatEGP = formatEGP;
exports.formatEGPAr = formatEGPAr;
exports.sumMinor = sumMinor;
exports.applyBps = applyBps;
exports.bpsToPercent = bpsToPercent;
/**
 * Money is always an integer number of minor units (piastres for EGP).
 * Never use floats for money: 0.1 + 0.2 !== 0.3 and a marketplace cannot
 * afford that. Every amount in the database is BIGINT piastres.
 */
exports.CURRENCY = "EGP";
exports.MINOR_PER_UNIT = 100;
function assertMinor(value, label = "amount") {
    if (!Number.isInteger(value)) {
        throw new Error(`${label} must be an integer number of piastres, got ${value}`);
    }
    if (!Number.isSafeInteger(value)) {
        throw new Error(`${label} is outside the safe integer range: ${value}`);
    }
    return value;
}
function toMinor(major) {
    return assertMinor(Math.round(major * exports.MINOR_PER_UNIT));
}
function toMajor(minor) {
    return assertMinor(minor) / exports.MINOR_PER_UNIT;
}
/** "1,234.50 EGP" */
function formatEGP(minor, opts = {}) {
    const { withCurrency = true } = opts;
    const major = toMajor(minor);
    const formatted = new Intl.NumberFormat("en-EG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(major);
    return withCurrency ? `${formatted} EGP` : formatted;
}
/** Arabic-friendly amount without relying on ICU locale data being present. */
function formatEGPAr(minor) {
    const major = toMajor(minor);
    const [whole, frac] = major.toFixed(2).split(".");
    const grouped = (whole ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${grouped}.${frac} ج.م`;
}
function sumMinor(values) {
    return values.reduce((acc, v) => acc + assertMinor(v), 0);
}
/** Apply a basis-points rate (10000 bps = 100%) and round half up. */
function applyBps(amount, bps) {
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
        throw new Error(`rate must be integer basis points 0..10000, got ${bps}`);
    }
    return Math.round((assertMinor(amount) * bps) / 10000);
}
function bpsToPercent(bps) {
    return `${(bps / 100).toFixed(2)}%`;
}
//# sourceMappingURL=money.js.map