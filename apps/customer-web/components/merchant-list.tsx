"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, Price } from "@gari-go/ui-web";
import { apiFetch, type MerchantSummary } from "@/lib/api";
import { useAreaStatus } from "@/lib/area";

/**
 * The merchant list follows the area the customer picked: governorate, markaz
 * and neighborhood. When that area is hidden or closed the shops are shown as
 * disabled, with the reason, and there is no order button to tap.
 */
export function MerchantList() {
  const area = useAreaStatus();
  const [merchants, setMerchants] = useState<MerchantSummary[] | null>(null);

  const code = area.location?.governorateCode ?? null;
  const unitId = area.unitId;

  useEffect(() => {
    if (!code || area.closed) {
      setMerchants([]);
      return;
    }
    setMerchants(null);
    const query = new URLSearchParams({ governorate: String(code) });
    if (unitId) query.set("unit", unitId);
    void apiFetch<{ merchants: MerchantSummary[] }>(`/catalog/merchants?${query.toString()}`)
      .then((data) => setMerchants(data.merchants))
      .catch(() => setMerchants([]));
  }, [code, unitId, area.closed]);

  if (!area.location) {
    return (
      <p className="rounded-2xl border border-dashed border-ink-300 p-6 text-center text-sm text-ink-500">
        اختر منطقتك أولًا لعرض المتاجر
      </p>
    );
  }

  if (area.closed) {
    return (
      <div className="rounded-2xl border border-ink-200 bg-ink-100/60 p-6 text-center">
        <p className="text-sm font-bold text-ink-700">المتاجر غير متاحة الآن</p>
        <p className="mt-1 text-xs text-ink-500">{area.reason} — لا يمكن الطلب من هذه المنطقة حتى يفتحها المتجر.</p>
      </div>
    );
  }

  if (merchants === null) {
    return <p className="py-6 text-center text-sm text-ink-500">جاري التحميل…</p>;
  }

  if (merchants.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-ink-300 p-6 text-center text-sm text-ink-500">
        لا توجد متاجر توصّل إلى منطقتك الآن
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {merchants.map((merchant) => (
        <Link
          key={merchant.id}
          href={`/merchants/${merchant.slug}`}
          className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-3 shadow-card"
        >
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-accent-50 text-accent-700">
            <Icon name="store" size={28} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink-900">{merchant.nameAr}</p>
            <p className="truncate text-xs text-ink-500">{merchant.nameEn}</p>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-500">
              {merchant.rating !== null ? <span>★ {merchant.rating.toFixed(1)}</span> : <span>جديد</span>}
              <span>·</span>
              <span>
                التوصيل <Price minor={merchant.deliveryFeeMinor} locale="ar" />
              </span>
            </div>
          </div>
          <span className="rounded-xl bg-accent-50 px-3 py-2 text-xs font-bold text-accent-700">اطلب</span>
        </Link>
      ))}
    </div>
  );
}
