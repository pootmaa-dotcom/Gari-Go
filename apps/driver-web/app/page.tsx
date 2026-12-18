"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Ltr, Price } from "@gari-go/ui-web";
import { apiFetch, clearSession, readSession, type DeliveriesResponse, type Delivery } from "@/lib/api";

/**
 * The driver's whole screen: what they are carrying, the address, the cash to
 * collect, and the one button that moves each delivery forward. No prices, no
 * commission, no other drivers' work.
 */
export default function DeliveriesPage() {
  const router = useRouter();
  const [session, setSession] = useState<{ name: string; phone: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<DeliveriesResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<DeliveriesResponse>("/driver/deliveries")
      .then(setData)
      .catch((e) => setError(String((e as Error).message)));
  }, []);

  useEffect(() => {
    setSession(readSession());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function advance(delivery: Delivery, action: "pickup" | "deliver") {
    setBusy(delivery.orderId);
    setError(null);
    setFlash(null);
    try {
      const result = await apiFetch<{ status: string; outstandingMinor?: number }>(
        `/driver/deliveries/${delivery.orderId}/${action}`,
        { method: "POST" },
      );
      setFlash(action === "pickup" ? `تم استلام ${delivery.code}` : `تم تسليم ${delivery.code}`);
      if (typeof result.outstandingMinor === "number" && data) {
        setData({ ...data, outstandingMinor: result.outstandingMinor });
      }
      load();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  if (!ready) return <main className="p-6 text-sm text-ink-500">…</main>;
  if (!session) return null;

  return (
    <main className="mx-auto min-h-screen max-w-[480px] pb-8">
      <header className="bg-ink-900 px-4 pb-4 pt-5 text-white">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] text-white/70">Gari Go · مندوب</p>
            <h1 className="text-lg font-black">{session.name}</h1>
          </div>
          <button
            onClick={() => {
              clearSession();
              setSession(null);
              router.replace("/login");
            }}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold"
          >
            خروج
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between rounded-xl bg-white/10 px-3 py-2">
          <span className="text-[11px] text-white/80">نقدية معك الآن</span>
          <span className="text-sm font-black text-white">
            <Price minor={data?.outstandingMinor ?? 0} locale="ar" />
          </span>
        </div>
      </header>

      <div className="px-3 py-4">
        {error ? <p className="mb-3 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">{error}</p> : null}
        {flash ? <p className="mb-3 rounded-xl bg-accent-50 p-3 text-xs font-semibold text-accent-700">{flash}</p> : null}

        <h2 className="mb-2 text-sm font-bold">طلباتك</h2>
        <div className="space-y-2">
          {(data?.deliveries ?? []).map((delivery) => (
            <div key={delivery.orderId} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{delivery.code}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    delivery.status === "PICKED_UP" ? "bg-accent-50 text-accent-700" : "bg-ink-100 text-ink-600"
                  }`}
                >
                  {delivery.status === "PICKED_UP" ? "معك" : "بانتظار الاستلام"}
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-700">{delivery.address}</p>
              {delivery.note ? (
                <p className="mt-1 rounded-lg bg-sand-50 px-2 py-1 text-[11px] text-ink-700">ملاحظة العميل: {delivery.note}</p>
              ) : null}
              <a href={`tel:${delivery.customerPhone}`} className="mt-0.5 block text-[11px] text-accent-700">
                <Ltr>{delivery.customerPhone}</Ltr>
              </a>
              <div className="mt-2 flex items-center justify-between rounded-xl bg-ink-100 px-3 py-2">
                <span className="text-[11px] text-ink-600">
                  {delivery.paymentMethod === "CASH_ON_DELIVERY" ? "تحصّل من العميل" : "مدفوع مقدمًا"}
                </span>
                {delivery.paymentMethod === "CASH_ON_DELIVERY" ? (
                  <Price minor={delivery.amountToCollectMinor} locale="ar" />
                ) : (
                  <span className="text-[11px] font-bold text-ink-500">لا نقدية</span>
                )}
              </div>
              <button
                onClick={() => advance(delivery, delivery.status === "ASSIGNED" ? "pickup" : "deliver")}
                disabled={busy === delivery.orderId}
                className="mt-2 h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500"
              >
                {busy === delivery.orderId ? "…" : delivery.status === "ASSIGNED" ? "استلمت الطلب" : "تم التسليم"}
              </button>
            </div>
          ))}
          {(data?.deliveries ?? []).length === 0 ? (
            <p className="rounded-2xl bg-white p-6 text-center text-xs text-ink-500">لا طلبات مسندة إليك الآن</p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
