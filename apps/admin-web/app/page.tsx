"use client";
import { useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { STATUS_AR, apiFetch, readSession, type AdminOrder, type Overview } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Shell } from "@/components/shell";

export default function DashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const showMoney = can(readSession(), "FINANCE_VIEW");
  const [orders, setOrders] = useState<AdminOrder[]>([]);

  useEffect(() => {
    void apiFetch<Overview>("/admin/overview").then(setOverview).catch(() => setOverview(null));
    void apiFetch<AdminOrder[]>("/admin/orders").then((rows) => setOrders(rows.slice(0, 6))).catch(() => setOrders([]));
  }, []);

  return (
    <Shell title="نظرة عامة">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-white p-3 shadow-card">
          <p className="text-[11px] text-ink-500">متاجر نشطة</p>
          <p className="text-xl font-black">{overview?.activeMerchants ?? "—"}</p>
        </div>
        <div className="rounded-2xl bg-white p-3 shadow-card">
          <p className="text-[11px] text-ink-500">إجمالي الطلبات</p>
          <p className="text-xl font-black">{overview?.orders ?? "—"}</p>
        </div>
        {showMoney ? (
          <>
            <div className="rounded-2xl bg-white p-3 shadow-card">
              <p className="text-[11px] text-ink-500">مبيعات مسلّمة</p>
              <Price minor={overview?.deliveredGmvMinor ?? 0} locale="ar" />
            </div>
            <div className="rounded-2xl bg-white p-3 shadow-card">
              <p className="text-[11px] text-ink-500">عمولة المنصة</p>
              <Price minor={overview?.commissionMinor ?? 0} locale="ar" />
            </div>
          </>
        ) : null}
      </div>

      <h3 className="mb-2 mt-5 text-sm font-bold">أحدث الطلبات</h3>
      <div className="space-y-2">
        {orders.map((order) => (
          <div key={order.id} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{order.code}</p>
              <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                {STATUS_AR[order.status] ?? order.status}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
              <span>{order.merchant}</span>
              <Price minor={order.totalMinor} locale="ar" />
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
