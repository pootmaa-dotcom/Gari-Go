"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { STATUS_AR, apiFetch, readSession, type OrderRow } from "@/lib/api";
import { BottomNav } from "@/components/bottom-nav";

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [state, setState] = useState<"loading" | "guest" | "ready">("loading");

  useEffect(() => {
    const session = readSession();
    if (!session) {
      setState("guest");
      return;
    }
    void apiFetch<OrderRow[]>("/orders", { token: session.accessToken })
      .then((rows) => {
        setOrders(rows);
        setState("ready");
      })
      .catch(() => setState("ready"));
  }, []);

  return (
    <main className="px-4 pt-6">
      <h1 className="mb-4 text-xl font-extrabold">طلباتي</h1>

      {state === "guest" ? (
        <div className="rounded-2xl border border-dashed border-ink-300 p-8 text-center">
          <p className="text-sm font-bold">سجّل الدخول لعرض طلباتك</p>
          <Link href="/account" className="mt-3 inline-flex rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-ink-900">
            تسجيل الدخول
          </Link>
        </div>
      ) : orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-ink-300 p-8 text-center text-sm text-ink-500">
          {state === "loading" ? "جاري التحميل…" : "لا توجد طلبات بعد"}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {orders.map((order) => (
            <li key={order.id}>
              <Link href={`/orders/${order.id}`} className="block rounded-2xl border border-ink-100 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold">{order.code}</p>
                  <span className="rounded-full bg-accent-50 px-2.5 py-1 text-[11px] font-bold text-accent-700">
                    {STATUS_AR[order.status] ?? order.status}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
                  <span>{new Date(order.createdAt).toLocaleString("ar-EG")}</span>
                  <Price minor={order.totalMinor} locale="ar" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <BottomNav />
    </main>
  );
}
