import { formatEGP, formatEGPAr } from "@gari-go/shared";

/** Money arrives as integer piastres. Never format a float here. */
export function Price({ minor, locale = "en" }: { minor: number; locale?: "en" | "ar" }) {
  const text = locale === "ar" ? formatEGPAr(minor) : formatEGP(minor);
  return <span className="tabular-nums font-semibold">{text}</span>;
}
