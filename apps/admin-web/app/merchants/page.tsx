"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, type MerchantRow } from "@/lib/api";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

const STATUS_AR: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_REVIEW: "بانتظار المراجعة",
  ACTIVE: "نشط",
  SUSPENDED: "موقوف",
  CLOSED: "مغلق",
};

export default function MerchantsPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<MerchantRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<MerchantRow[]>("/admin/merchants")
      .then(setRows)
      .catch((e) => {
        if ((e as { status?: number }).status === 403) setForbidden(true);
        setRows([]);
      });
  }, []);
  useEffect(load, [load]);

  async function setStatus(id: string, status: string) {
    setBusy(id);
    try {
      await apiFetch(`/admin/merchants/${id}/status`, { method: "POST", body: { status } });
      load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Shell title={`المتاجر (${rows.length})`}>
      <div className="space-y-2">
        {rows.map((merchant) => (
          <div key={merchant.id} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">{merchant.nameAr}</p>
                <p className="text-[11px] text-ink-500">
                  {merchant.nameEn} · {merchant.governorate}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  merchant.status === "ACTIVE" ? "bg-success/10 text-success" : "bg-ink-100 text-ink-700"
                }`}
              >
                {STATUS_AR[merchant.status] ?? merchant.status}
              </span>
            </div>
            <div className="mt-2 flex gap-2">
              {merchant.status !== "ACTIVE" ? (
                <button
                  disabled={busy === merchant.id}
                  onClick={() => setStatus(merchant.id, "ACTIVE")}
                  className="h-8 flex-1 rounded-lg bg-brand-600 text-[11px] font-bold text-ink-900 disabled:opacity-60"
                >
                  تفعيل
                </button>
              ) : (
                <button
                  disabled={busy === merchant.id}
                  onClick={() => setStatus(merchant.id, "SUSPENDED")}
                  className="h-8 flex-1 rounded-lg border border-danger/40 text-[11px] font-bold text-danger disabled:opacity-60"
                >
                  إيقاف
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
