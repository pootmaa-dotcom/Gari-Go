"use client";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { apiFetch, type Balance, type SettlementRow } from "@/lib/api";
import { Shell } from "@/components/shell";

const MEMO_AR: Record<string, string> = {
  ORDER_DELIVERED_COD: "تحصيل طلب — دفع عند الاستلام",
  ORDER_DELIVERED_PREPAID: "طلب مدفوع مقدمًا",
  ORDER_PLACED: "إنشاء طلب",
  ORDER_CANCELLED: "إلغاء طلب",
  REFUND_ISSUED: "مرتجع للعميل",
  SETTLEMENT_APPROVED: "اعتماد تسوية",
  SETTLEMENT_PAID: "تحويل تسوية",
  SETTLEMENT_REVERSED: "عكس تسوية",
  ADJUSTMENT: "تسوية يدوية",
};

const STATUS_AR: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_APPROVAL: "بانتظار الموافقة",
  APPROVED: "معتمد",
  PAID: "تم التحويل",
  FAILED: "فشل",
  CANCELLED: "ملغي",
};

export default function SettlementsPage() {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [rows, setRows] = useState<SettlementRow[]>([]);
  const [ledger, setLedger] = useState<Array<{ id: string; kind: string; memo: string; direction: string; amountMinor: number }>>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<Balance>("/merchant/finance/balance").then(setBalance).catch(() => setBalance(null));
    void apiFetch<SettlementRow[]>("/merchant/settlements").then(setRows).catch(() => setRows([]));
    void apiFetch<typeof ledger>("/merchant/finance/ledger?limit=10").then(setLedger).catch(() => setLedger([]));
  }, []);
  useEffect(load, [load]);

  async function request() {
    setBusy(true);
    setMessage(null);
    try {
      const to = new Date();
      const from = new Date(to.getTime() - 30 * 24 * 3600 * 1000);
      await apiFetch("/merchant/finance/settlements", {
        method: "POST",
        body: { from: from.toISOString(), to: to.toISOString() },
      });
      setMessage("تم إنشاء طلب تسوية");
      load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذر إنشاء التسوية");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="الحسابات والتسويات">
      {balance ? (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">متاح للتحويل</p>
            <Price minor={balance.availableMinor} locale="ar" />
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">قيد التسوية</p>
            <Price minor={balance.pendingMinor} locale="ar" />
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">إجمالي المبيعات</p>
            <Price minor={balance.lifetimeGrossMinor} locale="ar" />
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">عمولات جاري جو</p>
            <Price minor={balance.lifetimeCommissionMinor} locale="ar" />
          </div>
        </div>
      ) : null}

      <button disabled={busy} onClick={request} className="mb-3 h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
        {busy ? "…" : "طلب تسوية آخر 30 يوم"}
      </button>
      {message ? <p className="mb-3 text-xs text-ink-500">{message}</p> : null}

      <h3 className="mb-2 text-sm font-bold">التسويات</h3>
      <div className="space-y-2">
        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-5 text-center text-xs text-ink-500">لا توجد تسويات</p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{row.code}</p>
                <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                  {STATUS_AR[row.status] ?? row.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
                <span>{row.orderCount} طلب</span>
                <Price minor={row.netMinor} locale="ar" />
              </div>
            </div>
          ))
        )}
      </div>

      <h3 className="mb-2 mt-5 text-sm font-bold">آخر الحركات المالية</h3>
      <div className="space-y-1.5">
        {ledger.map((line) => (
          <div key={line.id} className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs shadow-card">
            <span className="text-ink-700">{MEMO_AR[line.kind] ?? line.memo}</span>
            <span className={line.direction === "CREDIT" ? "font-bold text-success" : "font-bold text-danger"}>
              {line.direction === "CREDIT" ? "+" : "−"}
              <Price minor={line.amountMinor} locale="ar" />
            </span>
          </div>
        ))}
      </div>
    </Shell>
  );
}
