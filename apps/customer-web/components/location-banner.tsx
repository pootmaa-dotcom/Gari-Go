"use client";
import Link from "next/link";
import { useAreaStatus } from "@/lib/area";

/**
 * The saved area can be hidden or closed by the owner at any time. When that
 * happens the customer gets a plain Arabic sentence and a way to pick again,
 * instead of an empty storefront they cannot explain.
 */
export function LocationBanner() {
  const area = useAreaStatus();

  if (!area.location) {
    return (
      <div className="px-4 pt-4">
        <Link
          href="/location"
          className="flex items-center justify-between gap-2 rounded-2xl bg-accent-50 px-3 py-3 text-xs font-bold text-accent-700"
        >
          <span className="min-w-0 break-words">اختر منطقتك لعرض المتاجر القريبة</span>
          <span aria-hidden>›</span>
        </Link>
      </div>
    );
  }

  if (area.closed) {
    return (
      <div className="px-4 pt-4">
        <Link
          href="/location"
          className="block rounded-2xl bg-danger/10 px-3 py-3 text-[11px] font-bold leading-relaxed text-danger"
        >
          <span className="block break-words">
            {area.reason} ({area.location.pathNames.join(" · ")}). اضغط لاختيار منطقة أخرى.
          </span>
        </Link>
      </div>
    );
  }

  return (
    <div className="px-4 pt-4">
      <Link
        href="/location"
        className="flex items-center justify-between gap-2 rounded-2xl bg-sand-50 px-3 py-3 text-xs font-bold text-ink-700"
      >
        <span className="min-w-0 break-words">توصيل إلى: {area.location.pathNames.join(" · ")}</span>
        <span className="shrink-0 text-accent-700">تغيير</span>
      </Link>
    </div>
  );
}
