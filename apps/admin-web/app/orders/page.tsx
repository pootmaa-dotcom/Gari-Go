"use client";
import { useCallback, useEffect, useState } from "react";
import { Ltr, Price } from "@gari-go/ui-web";
import { PAYMENT_AR, STATUS_AR, apiFetch, type AdminOrder } from "@/lib/api";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

const STATUSES = [
  "AWAITING_MERCHANT",
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED_BY_PLATFORM",
];

export default function OrdersPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<AdminOrder[]>([]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<AdminOrder[]>(`/admin/orders${filter ? `?status=${filter}` : ""}`)
      .then(setRows)
      .catch(() => setRows([]));
  }, [filter]);
  useEffect(load, [load]);

  async function setStatus(id: string, status: string) {
    setBusy(id);
    try {
      await apiFetch(`/admin/orders/${id}/status`, { method: "POST", body: { status } });
      load();
    } finally {
      setBusy(null);
    }
  }

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="كل الطلبات">
      <select
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="mb-3 h-10 w-full rounded-xl border border-ink-300 bg-white px-3 text-xs"
      >
        <option value="">كل الحالات</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_AR[s] ?? s}
          </option>
        ))}
      </select>

      <div className="space-y-2">
        {rows.map((order) => (
          <div key={order.id} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{order.code}</p>
              <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                {STATUS_AR[order.status] ?? order.status}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-ink-100 px-2 py-0.5 font-bold text-ink-600">
                {PAYMENT_AR[order.paymentStatus] ?? order.paymentStatus}
              </span>
              <span className="text-ink-500">{order.paymentMethod === "KASHIER_CARD" ? "بطاقة" : "عند الاستلام"}</span>
            </p>
            <p className="text-[11px] text-ink-500">
              <Ltr>{order.merchant}</Ltr> · {order.itemCount} عنصر
              {order.commissionMinor === null ? null : (
                <>
                  {" · عمولة "}
                  <Price minor={order.commissionMinor} locale="ar" />
                </>
              )}
            </p>
            <div className="mt-1 flex items-center justify-between">
              <Price minor={order.totalMinor} locale="ar" />
              <select
                disabled={busy === order.id}
                value={order.status}
                onChange={(e) => setStatus(order.id, e.target.value)}
                className="h-8 rounded-lg border border-ink-300 px-2 text-[11px]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_AR[s] ?? s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
