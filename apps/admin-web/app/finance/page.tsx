"use client";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { apiFetch, type CommissionRuleRow, type SettlementRow } from "@/lib/api";
import { Shell } from "@/components/shell";

const SETTLEMENT_AR: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_APPROVAL: "بانتظار الموافقة",
  APPROVED: "معتمد",
  PAID: "تم التحويل",
  FAILED: "فشل",
  CANCELLED: "ملغي",
};

export default function FinancePage() {
  const [rules, setRules] = useState<CommissionRuleRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [integrity, setIntegrity] = useState<{ balanced: boolean; debitMinor: number; creditMinor: number } | null>(null);
  const [rate, setRate] = useState("10");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiFetch<CommissionRuleRow[]>("/admin/commission-rules").then(setRules).catch(() => setRules([]));
    void apiFetch<SettlementRow[]>("/admin/settlements").then(setSettlements).catch(() => setSettlements([]));
    void apiFetch<typeof integrity>("/admin/finance/integrity").then(setIntegrity).catch(() => setIntegrity(null));
  }, []);
  useEffect(load, [load]);

  async function addRule() {
    setBusy(true);
    try {
      await apiFetch("/admin/commission-rules", {
        method: "POST",
        body: { scope: "PLATFORM", rateBps: Math.round(Number(rate) * 100), basis: "GOODS_SUBTOTAL" },
      });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function pay(id: string) {
    setBusy(true);
    try {
      await apiFetch(`/admin/finance/settlements/${id}/pay`, { method: "POST" });
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="المالية">
      {integrity ? (
        <div className={`mb-3 rounded-2xl p-3 text-xs font-bold ${integrity.balanced ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
          {integrity.balanced ? "الدفتر متوازن ✓" : "الدفتر غير متوازن ✕"} · مدين <Price minor={integrity.debitMinor} locale="ar" /> · دائن{" "}
          <Price minor={integrity.creditMinor} locale="ar" />
        </div>
      ) : null}

      <h3 className="mb-2 text-sm font-bold">قواعد العمولة</h3>
      <div className="mb-3 rounded-2xl bg-white p-3 shadow-card">
        <div className="flex gap-2">
          <input
            className="h-10 flex-1 rounded-xl border border-ink-300 px-3 text-sm"
            inputMode="decimal"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder="نسبة %"
          />
          <button disabled={busy} onClick={addRule} className="h-10 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white disabled:bg-ink-300">
            تحديث النسبة
          </button>
        </div>
        <ul className="mt-2 space-y-1 text-[11px] text-ink-500">
          {rules.slice(0, 3).map((rule) => (
            <li key={rule.id}>
              {rule.scope === "PLATFORM" ? "كل المنصة" : rule.merchant} · {(rule.rateBps / 100).toFixed(2)}%{" "}
              {rule.effectiveTo ? "(منتهية)" : "(سارية)"}
            </li>
          ))}
        </ul>
      </div>

      <h3 className="mb-2 text-sm font-bold">التسويات</h3>
      <div className="space-y-2">
        {settlements.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-5 text-center text-xs text-ink-500">لا توجد تسويات</p>
        ) : (
          settlements.map((row) => (
            <div key={row.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{row.merchant}</p>
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
                  {SETTLEMENT_AR[row.status] ?? row.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
                <span>{row.orderCount} طلب</span>
                <Price minor={row.netMinor} locale="ar" />
              </div>
              {row.status !== "PAID" ? (
                <button disabled={busy} onClick={() => pay(row.id)} className="mt-2 h-8 w-full rounded-lg bg-ink-900 text-[11px] font-bold text-white disabled:opacity-60">
                  تأكيد التحويل
                </button>
              ) : null}
            </div>
          ))
        )}
      </div>
    </Shell>
  );
}
