"use client";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import Link from "next/link";
import { apiFetch, type SettlementRow } from "@/lib/api";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

const SETTLEMENT_AR: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_APPROVAL: "بانتظار الموافقة",
  APPROVED: "معتمد",
  PAID: "تم التحويل",
  FAILED: "فشل",
  CANCELLED: "ملغي",
};

export default function FinancePage() {
  const [forbidden, setForbidden] = useState(false);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [integrity, setIntegrity] = useState<{ balanced: boolean; debitMinor: number; creditMinor: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiFetch<SettlementRow[]>("/admin/settlements")
      .then(setSettlements)
      .catch((e) => {
        if ((e as { status?: number }).status === 403) setForbidden(true);
        setSettlements([]);
      });
    void apiFetch<typeof integrity>("/admin/finance/integrity").then(setIntegrity).catch(() => setIntegrity(null));
  }, []);
  useEffect(load, [load]);

  async function approve(id: string) {
    setBusy(true);
    try {
      await apiFetch(`/admin/finance/settlements/${id}/approve`, { method: "POST" });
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

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="المالية">
      {integrity ? (
        <div className={`mb-3 rounded-2xl p-3 text-xs font-bold ${integrity.balanced ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
          {integrity.balanced ? "الدفتر متوازن ✓" : "الدفتر غير متوازن ✕"} · مدين <Price minor={integrity.debitMinor} locale="ar" /> · دائن{" "}
          <Price minor={integrity.creditMinor} locale="ar" />
        </div>
      ) : null}

      <Link href="/fees" className="mb-3 flex items-center justify-between rounded-2xl bg-white p-3 shadow-card">
        <div>
          <p className="text-sm font-bold">الرسوم والضرائب</p>
          <p className="text-[11px] text-ink-500">كل نسبة تُدخل هناك، وما لا نسبة له لا يُحسب</p>
        </div>
        <span className="text-ink-400">‹</span>
      </Link>

      <h3 className="mb-2 text-sm font-bold">التسويات</h3>
      <div className="space-y-2">
        {settlements.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-5 text-center text-xs text-ink-500">لا توجد تسويات</p>
        ) : (
          settlements.map((row) => (
            <div key={row.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{row.merchant}</p>
                <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                  {SETTLEMENT_AR[row.status] ?? row.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
                <span>{row.orderCount} طلب</span>
                <Price minor={row.netMinor} locale="ar" />
              </div>
              {row.status === "PENDING_APPROVAL" ? (
                <button disabled={busy} onClick={() => approve(row.id)} className="mt-2 h-8 w-full rounded-lg bg-brand-600 text-[11px] font-bold text-ink-900 disabled:opacity-60">
                  اعتماد التسوية
                </button>
              ) : null}
              {row.status === "APPROVED" ? (
                <button disabled={busy} onClick={() => pay(row.id)} className="mt-2 h-8 w-full rounded-lg bg-ink-900 text-[11px] font-bold text-white disabled:opacity-60">
                  تأكيد التحويل
                </button>
              ) : null}
              {row.status === "PAID" && row.payoutReference ? (
                <p className="mt-1 text-[10px] text-ink-500">مرجع التحويل البنكي: {row.payoutReference}</p>
              ) : null}
            </div>
          ))
        )}
      </div>
    </Shell>
  );
}
