"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Ltr, Price } from "@gari-go/ui-web";
import { PAYMENT_AR, STATUS_AR, apiFetch, readSession } from "@/lib/api";
import { BottomNav } from "@/components/bottom-nav";

interface TimelineStep {
  status: string;
  at: string;
  actorType: string;
}

interface OrderDetail {
  id: string;
  code: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  itemsSubtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  createdAt: string;
  merchant: { nameAr: string; nameEn: string };
  items: Array<{ id: string; nameAr: string; quantity: number; lineTotalMinor: number }>;
  timeline: TimelineStep[];
  /** the breakdown the order was priced with, frozen at checkout */
  pricingSnapshot: {
    lines?: Array<{ kind: string; labelAr: string; amountMinor: number; customerMinor: number; borneBy: string }>;
  } | null;
  /** present only once the platform has given the order to a driver */
  driver: { fullName: string; phone: string; status: string } | null;
}

const FINAL = ["DELIVERED", "CANCELLED_BY_CUSTOMER", "CANCELLED_BY_MERCHANT", "CANCELLED_BY_PLATFORM", "REFUNDED"];

const FLOW = ["AWAITING_MERCHANT", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function OrderPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const session = readSession();
    if (!session) {
      setError("سجّل الدخول لعرض الطلب");
      return;
    }
    try {
      setOrder(await apiFetch<OrderDetail>(`/orders/${params.id}`, { token: session.accessToken }));
    } catch {
      setError("تعذر تحميل الطلب");
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // The order moves on the platform's side, not in this tab: a driver is
  // assigned, the parcel is picked up. Keep asking while the order is live so
  // the customer does not have to pull to refresh. Stops once it is final.
  useEffect(() => {
    if (!order || FINAL.includes(order.status)) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [order?.status, load, order]);

  if (error) {
    return (
      <main className="px-4 pt-6">
        <p className="rounded-2xl border border-dashed border-ink-300 p-8 text-center text-sm text-ink-500">{error}</p>
        <BottomNav />
      </main>
    );
  }

  if (!order) {
    return (
      <main className="px-4 pt-6">
        <p className="text-sm text-ink-500">جاري التحميل…</p>
        <BottomNav />
      </main>
    );
  }

  const reachedIndex = FLOW.indexOf(order.status);

  return (
    <main className="px-4 pt-6">
      <div className="rounded-3xl bg-ink-900 p-5 text-white">
        <p className="text-xs text-white/80">رقم الطلب</p>
        <h1 className="text-xl font-black">{order.code}</h1>
        <p className="mt-1 text-sm">{STATUS_AR[order.status] ?? order.status}</p>
        <p className="mt-0.5 text-xs text-white/80">{order.merchant.nameAr}</p>
      </div>

      <section className="mt-5">
        <h2 className="mb-3 text-sm font-bold">حالة الطلب</h2>
        <ol className="space-y-3">
          {FLOW.map((step, index) => {
            const done = reachedIndex >= index;
            return (
              <li key={step} className="flex items-center gap-3">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    done ? "bg-brand-600 text-ink-900" : "bg-ink-100 text-ink-500"
                  }`}
                >
                  {done ? "✓" : index + 1}
                </span>
                <span className={`text-sm ${done ? "font-bold text-ink-900" : "text-ink-500"}`}>
                  {STATUS_AR[step] ?? step}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {order.driver ? (
        <section className="mt-5 rounded-2xl border border-brand-100 bg-brand-50 p-4">
          <h2 className="text-sm font-bold text-accent-700">المندوب</h2>
          <p className="mt-1 text-sm font-bold text-ink-900">{order.driver.fullName}</p>
          <a href={`tel:${order.driver.phone}`} className="mt-0.5 block text-xs font-semibold text-accent-700">
            <Ltr>{order.driver.phone}</Ltr>
          </a>
          <p className="mt-1 text-[11px] text-ink-500">
            {order.driver.status === "DELIVERED" ? "سلّم طلبك" : order.driver.status === "PICKED_UP" ? "استلم طلبك وفي الطريق إليك" : "في طريقه لاستلام طلبك"}
          </p>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-bold">المنتجات</h2>
        <ul className="space-y-2">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between rounded-xl border border-ink-100 p-3 text-sm">
              <span>
                {item.nameAr} × {item.quantity}
              </span>
              <Price minor={item.lineTotalMinor} locale="ar" />
            </li>
          ))}
        </ul>
        <div className="mt-3 rounded-2xl bg-sand-50 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-500">المنتجات</span>
            <Price minor={order.itemsSubtotalMinor} locale="ar" />
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-ink-500">التوصيل</span>
            <Price minor={order.deliveryFeeMinor} locale="ar" />
          </div>
          {/* What checkout charged, with the same labels. A customer who paid a
              fee has to be able to find it on the order afterwards. */}
          {(order.pricingSnapshot?.lines ?? [])
            .filter((line) => line.kind !== "DELIVERY" && line.customerMinor > 0)
            .map((line) => (
              <div key={`${line.kind}-${line.labelAr}`} className="mt-1 flex justify-between">
                <span className="text-ink-500">{line.labelAr}</span>
                <Price minor={line.customerMinor} locale="ar" />
              </div>
            ))}
          <div className="mt-2 flex justify-between border-t border-ink-200 pt-2 font-bold">
            <span>الإجمالي</span>
            <Price minor={order.totalMinor} locale="ar" />
          </div>
          <p className="mt-2 text-[11px] text-ink-500">
            {order.paymentMethod === "KASHIER_CARD" ? "دفع إلكتروني بالبطاقة" : "الدفع عند الاستلام"}
            {" · "}
            <span className="font-bold text-ink-700">{PAYMENT_AR[order.paymentStatus] ?? order.paymentStatus}</span>
          </p>
        </div>
      </section>

      <Link href="/orders" className="mt-5 block text-center text-sm font-semibold text-accent-700">
        كل طلباتي
      </Link>
      <BottomNav />
    </main>
  );
}
