"use client";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { apiFetch } from "@/lib/api";
import { Shell } from "@/components/shell";

type Line = {
  kind: string;
  labelAr: string;
  amountMinor: number;
  borneBy: "CUSTOMER" | "SELLER" | "SPLIT";
  customerMinor: number;
  sellerMinor: number;
};

type Preview = {
  itemsSubtotalMinor: number;
  lines: Line[];
  deliveryLine: { labelAr: string; amountMinor: number } | null;
  unconfigured: string[];
  customerTotalMinor: number;
  sellerNetMinor: number;
};

const KIND_AR: Record<string, string> = {
  PLATFORM_COMMISSION: "عمولة المنصة",
  SERVICE_FEE: "رسوم خدمة",
  PAYMENT_FEE: "رسوم الدفع الإلكتروني",
  DELIVERY: "التوصيل",
  TAX: "ضريبة",
};

/**
 * What the seller sees before publishing: the price they typed, the split, and
 * what lands in their pocket. Any fee kind with no configured rate is named as
 * unconfigured rather than printed as zero.
 */
export default function PricingPreviewPage() {
  const [price, setPrice] = useState("150");
  const [delivery, setDelivery] = useState("15");
  const [method, setMethod] = useState<"CASH_ON_DELIVERY" | "KASHIER_CARD">("CASH_ON_DELIVERY");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const items = Math.round(Number(price || "0") * 100);
    const fee = Math.round(Number(delivery || "0") * 100);
    if (!Number.isFinite(items) || items < 0) return;
    void apiFetch<Preview>(
      `/merchant/pricing-preview?itemsSubtotalMinor=${items}&deliveryFeeMinor=${fee}&paymentMethod=${method}`,
    )
      .then((res) => {
        setPreview(res);
        setError(null);
      })
      .catch(() => setError("تعذر حساب السعر"));
  }, [price, delivery, method]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <Shell title="معاينة السعر">
      <p className="mb-3 rounded-2xl bg-white p-3 text-[11px] leading-5 text-ink-600 shadow-card">
        هذه هي نفس الحسابات التي سيراها العميل في الفاتورة. ما لا نسبة له لا يُحسب، ويظهر هنا
        بوصفه «غير مُعرّف» بدل أن يظهر صفرًا.
      </p>

      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-card">
        <label className="block text-[11px] font-bold text-ink-600">سعر المنتج (ج.م)</label>
        <input
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          inputMode="decimal"
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-lg font-black"
        />
        <label className="block text-[11px] font-bold text-ink-600">التوصيل (ج.م)</label>
        <input
          value={delivery}
          onChange={(event) => setDelivery(event.target.value)}
          inputMode="decimal"
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
        />
        <select
          value={method}
          onChange={(event) => setMethod(event.target.value as "CASH_ON_DELIVERY" | "KASHIER_CARD")}
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
        >
          <option value="CASH_ON_DELIVERY">الدفع عند الاستلام</option>
          <option value="KASHIER_CARD">بطاقة (إلكتروني)</option>
        </select>
      </div>

      {error ? <p className="mt-3 text-xs font-bold text-danger">{error}</p> : null}

      {preview ? (
        <div className="mt-3 rounded-2xl bg-white p-3 shadow-card">
          <div className="flex items-center justify-between border-b border-ink-100 pb-2 text-sm">
            <span className="text-ink-600">سعر المنتج</span>
            <Price minor={preview.itemsSubtotalMinor} locale="ar" />
          </div>
          {preview.deliveryLine ? (
            <div className="flex items-center justify-between border-b border-ink-100 py-2 text-sm">
              <span className="text-ink-600">{preview.deliveryLine.labelAr}</span>
              <Price minor={preview.deliveryLine.amountMinor} locale="ar" />
            </div>
          ) : null}
          {preview.lines.length === 0 ? (
            <p className="py-2 text-[11px] text-ink-500">لا توجد رسوم أو ضرائب مُعرّفة بعد.</p>
          ) : (
            preview.lines.map((line) => (
              <div key={line.kind} className="flex items-center justify-between border-b border-ink-100 py-2 text-sm">
                <span className="text-ink-600">
                  {line.labelAr || KIND_AR[line.kind]}
                  <span className="ms-1 text-[10px] text-ink-400">
                    {line.borneBy === "CUSTOMER" ? "(على العميل)" : line.borneBy === "SELLER" ? "(على البائع)" : "(مشتركة)"}
                  </span>
                </span>
                <Price minor={line.amountMinor} locale="ar" />
              </div>
            ))
          )}
          <div className="flex items-center justify-between pt-2 text-sm font-bold">
            <span>إجمالي العميل</span>
            <Price minor={preview.customerTotalMinor} locale="ar" />
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl bg-success/10 px-2 py-2 text-sm font-black text-success">
            <span>صافي ما يصلك</span>
            <Price minor={preview.sellerNetMinor} locale="ar" />
          </div>
          {preview.unconfigured.length > 0 ? (
            <div className="mt-3 rounded-xl bg-danger/10 p-2">
              <p className="text-[11px] font-bold text-danger">غير مُعرّف في النظام الآن:</p>
              <p className="mt-1 text-[11px] text-danger">
                {preview.unconfigured.map((kind) => KIND_AR[kind] ?? kind).join(" · ")}
              </p>
              <p className="mt-1 text-[10px] text-ink-500">لن تُحسب هذه البنود في الفاتورة حتى تُدخل نسبتها من لوحة الإدارة.</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Shell>
  );
}
