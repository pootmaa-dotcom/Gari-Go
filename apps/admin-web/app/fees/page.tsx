"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

type FeeRule = {
  id: string;
  labelAr: string;
  rateBps: number | null;
  fixedMinor: number | null;
  borneBy: "CUSTOMER" | "SELLER" | "SPLIT";
  appliesTo: "GOODS" | "GOODS_PLUS_DELIVERY";
  sellerType: "BUSINESS" | "INDIVIDUAL" | null;
  categoryId: string | null;
  isEnabled: boolean;
};

type FeeKindRow = { kind: string; configured: boolean; rules: FeeRule[] };

const KIND_AR: Record<string, string> = {
  PLATFORM_COMMISSION: "عمولة المنصة",
  SERVICE_FEE: "رسوم خدمة",
  PAYMENT_FEE: "رسوم الدفع الإلكتروني",
  DELIVERY: "التوصيل",
  TAX: "ضريبة",
};

const KIND_NOTE_AR: Record<string, string> = {
  PLATFORM_COMMISSION: "تُخصم من نصيب البائع من كل طلب",
  SERVICE_FEE: "رسم ثابت أو نسبة على الطلب",
  PAYMENT_FEE: "تُطبَّق على الدفع الإلكتروني فقط، ولا تظهر في الدفع عند الاستلام",
  DELIVERY: "تُحسب من منطقة التوصيل إن فُعّلت هنا",
  TAX: "لا تُحسب أي ضريبة قبل إدخال نسبتها هنا",
};

const BORNE_AR: Record<string, string> = {
  CUSTOMER: "يتحمّلها العميل",
  SELLER: "يتحمّلها البائع",
  SPLIT: "مشتركة",
};

const SCOPE_AR: Record<string, string> = {
  BUSINESS: "للأنشطة التجارية",
  INDIVIDUAL: "للأفراد",
};

export default function FeesPage() {
  const [forbidden, setForbidden] = useState(false);
  const [kinds, setKinds] = useState<FeeKindRow[]>([]);
  const [kind, setKind] = useState("TAX");
  const [rate, setRate] = useState("");
  const [borneBy, setBorneBy] = useState<"CUSTOMER" | "SELLER">("CUSTOMER");
  const [sellerType, setSellerType] = useState<"" | "BUSINESS" | "INDIVIDUAL">("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<{ kinds: FeeKindRow[] }>("/admin/fee-rules")
      .then((res) => setKinds(res.kinds ?? []))
      .catch(() => setKinds([]));
  }, []);
  useEffect(load, [load]);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/admin/fee-rules", {
        method: "POST",
        body: {
          kind,
          labelAr: label.trim().length > 0 ? label.trim() : KIND_AR[kind],
          // the rate is typed by the owner, in percent; nothing is pre-filled
          rateBps: Math.round(Number(rate) * 100),
          borneBy,
          sellerType: sellerType === "" ? null : sellerType,
          isEnabled: true,
        },
      });
      setRate("");
      setLabel("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ النسبة");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(id: string, isEnabled: boolean) {
    setBusy(true);
    try {
      await apiFetch(`/admin/fee-rules/${id}`, { method: "PATCH", body: { isEnabled } });
      load();
    } finally {
      setBusy(false);
    }
  }

  const unconfigured = kinds.filter((row) => !row.configured).length;

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="الرسوم والضرائب">
      <p className="mb-3 rounded-2xl bg-white p-3 text-[11px] leading-5 text-ink-600 shadow-card">
        لا توجد أي نسبة جاهزة في النظام. كل رسم أو ضريبة تظهر هنا بحالة «غير مُعرّف» حتى تُدخل نسبتها،
        وما لا نسبة له لا يُحسب ولا يظهر في فاتورة العميل.
      </p>

      {kinds.length > 0 ? (
        <div
          className={`mb-3 rounded-2xl p-3 text-xs font-bold ${
            unconfigured > 0 ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
          }`}
        >
          {unconfigured > 0 ? `${unconfigured} من ${kinds.length} غير مُعرّف` : "كل الأنواع مُعرّفة"}
        </div>
      ) : null}

      <div className="space-y-2">
        {kinds.map((row) => (
          <div key={row.kind} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{KIND_AR[row.kind] ?? row.kind}</p>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  row.configured ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                }`}
              >
                {row.configured ? "مُعرّف" : "غير مُعرّف"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-ink-500">{KIND_NOTE_AR[row.kind]}</p>
            {row.rules.length > 0 ? (
              <div className="mt-2 space-y-1">
                {row.rules.map((rule) => (
                  <div key={rule.id} className="flex items-center justify-between rounded-xl bg-ink-100 px-2 py-1.5 text-[11px]">
                    <span>
                      {rule.rateBps !== null ? `${rule.rateBps / 100}%` : ""}
                      {rule.fixedMinor ? ` + ${(rule.fixedMinor / 100).toFixed(2)} ج.م` : ""} · {BORNE_AR[rule.borneBy]}
                      {rule.sellerType ? ` · ${SCOPE_AR[rule.sellerType]}` : " · كل البائعين"}
                    </span>
                    <button
                      disabled={busy}
                      onClick={() => toggle(rule.id, !rule.isEnabled)}
                      className={`rounded-lg px-2 py-1 font-bold ${
                        rule.isEnabled ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
                      }`}
                    >
                      {rule.isEnabled ? "إيقاف" : "تفعيل"}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <h3 className="mb-2 mt-5 text-sm font-bold">إضافة نسبة</h3>
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-card">
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
        >
          {kinds.map((row) => (
            <option key={row.kind} value={row.kind}>
              {KIND_AR[row.kind] ?? row.kind}
            </option>
          ))}
        </select>
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="الاسم الذي يظهر للعميل (اختياري)"
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
        />
        <div className="flex gap-2">
          <input
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            inputMode="decimal"
            placeholder="النسبة %"
            className="w-1/2 rounded-xl bg-ink-100 px-3 py-2 text-sm"
          />
          <select
            value={borneBy}
            onChange={(event) => setBorneBy(event.target.value as "CUSTOMER" | "SELLER")}
            className="w-1/2 rounded-xl bg-ink-100 px-3 py-2 text-sm"
          >
            <option value="CUSTOMER">يتحمّلها العميل</option>
            <option value="SELLER">يتحمّلها البائع</option>
          </select>
        </div>
        <select
          value={sellerType}
          onChange={(event) => setSellerType(event.target.value as "" | "BUSINESS" | "INDIVIDUAL")}
          className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
        >
          <option value="">كل البائعين</option>
          <option value="BUSINESS">الأنشطة التجارية فقط</option>
          <option value="INDIVIDUAL">الأفراد فقط</option>
        </select>
        {error ? <p className="text-[11px] font-bold text-danger">{error}</p> : null}
        <button
          disabled={busy || rate.trim().length === 0}
          onClick={add}
          className="w-full rounded-xl bg-brand-600 py-2 text-sm font-bold text-ink-900 disabled:opacity-50"
        >
          حفظ النسبة
        </button>
      </div>
    </Shell>
  );
}
