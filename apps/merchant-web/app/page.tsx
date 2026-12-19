"use client";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { PAYMENT_AR, STATUS_AR, apiFetch, type Balance, type MerchantOrder } from "@/lib/api";
import { Shell } from "@/components/shell";

const NEXT_ACTION: Record<string, { label: string; next: string; tone: string }> = {
  AWAITING_MERCHANT: { label: "قبول الطلب", next: "CONFIRMED", tone: "bg-brand-600 text-ink-900" },
  CONFIRMED: { label: "ابدأ التحضير", next: "PREPARING", tone: "bg-brand-600 text-ink-900" },
  PREPARING: { label: "جاهز للمندوب", next: "READY_FOR_PICKUP", tone: "bg-brand-600 text-ink-900" },
  READY_FOR_PICKUP: { label: "خرج مع المندوب", next: "OUT_FOR_DELIVERY", tone: "bg-ink-900 text-white" },
  OUT_FOR_DELIVERY: { label: "تم التسليم", next: "DELIVERED", tone: "bg-success text-white" },
};

export default function DashboardPage() {
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<MerchantOrder[]>("/merchant/orders").then(setOrders).catch(() => setOrders([]));
    void apiFetch<Balance>("/merchant/finance/balance").then(setBalance).catch(() => setBalance(null));
  }, []);

  useEffect(load, [load]);

  async function move(order: MerchantOrder, status: string) {
    setBusyId(order.id);
    try {
      await apiFetch(`/merchant/orders/${order.id}/status`, { method: "PATCH", body: { status } });
      load();
    } finally {
      setBusyId(null);
    }
  }

  const open = orders.filter((o) => !o.status.startsWith("CANCELLED") && o.status !== "DELIVERED");

  return (
    <Shell title="طلبات اليوم">
      {balance ? (
        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">متاح للتحويل</p>
            <Price minor={balance.availableMinor} locale="ar" />
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-[11px] text-ink-500">قيد التسوية</p>
            <Price minor={balance.pendingMinor} locale="ar" />
          </div>
        </div>
      ) : null}

      <h3 className="mb-2 text-sm font-bold">طلبات جارية ({open.length})</h3>
      <div className="space-y-2.5">
        {orders.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center text-sm text-ink-500">
            لا توجد طلبات بعد
          </p>
        ) : (
          orders.map((order) => {
            const action = NEXT_ACTION[order.status];
            return (
              <div key={order.id} className="rounded-2xl bg-white p-3 shadow-card">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold">{order.code}</p>
                  <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                    {STATUS_AR[order.status] ?? order.status}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
                  <span>
                    {order.itemCount} عنصر · {order.paymentMethod === "CASH_ON_DELIVERY" ? "كاش" : "كارت"} ·{" "}
                    <span className="font-bold text-ink-700">{PAYMENT_AR[order.paymentStatus] ?? order.paymentStatus}</span>
                  </span>
                  <Price minor={order.totalMinor} locale="ar" />
                </div>
                <div className="mt-2 flex items-center justify-between rounded-xl bg-sand-50 px-3 py-2 text-[11px]">
                  <span className="text-ink-500">صافي لك</span>
                  <Price minor={order.merchantNetMinor} locale="ar" />
                </div>
                {action ? (
                  <div className="mt-2 flex gap-2">
                    <button
                      disabled={busyId === order.id}
                      onClick={() => move(order, action.next)}
                      className={`h-9 flex-1 rounded-xl text-xs font-bold ${action.tone} disabled:opacity-60`}
                    >
                      {action.label}
                    </button>
                    {order.status === "AWAITING_MERCHANT" ? (
                      <button
                        disabled={busyId === order.id}
                        onClick={() => move(order, "CANCELLED_BY_MERCHANT")}
                        className="h-9 rounded-xl border border-ink-300 px-3 text-xs font-bold text-ink-700"
                      >
                        رفض
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </Shell>
  );
}
