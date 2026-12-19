"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { ApiFailure, apiFetch, readSession, type AddressRow, type OrderRow } from "@/lib/api";
import { cartTotal, useCart, writeCart } from "@/lib/cart";
import { BottomNav } from "@/components/bottom-nav";

type Invoice = {
  items: Array<{ productId: string; nameAr: string; quantity: number; lineTotalMinor: number }>;
  deliveryLine: { labelAr: string; amountMinor: number } | null;
  lines: Array<{ kind: string; labelAr: string; customerMinor: number }>;
  unconfigured: string[];
  customerTotalMinor: number;
};

export default function CheckoutPage() {
  const router = useRouter();
  const cart = useCart();
  const [addresses, setAddresses] = useState<AddressRow[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    const session = readSession();
    if (!session) return;
    void apiFetch<AddressRow[]>("/auth/me/addresses", { token: session.accessToken })
      .then((rows) => {
        setAddresses(rows);
        setAddressId(rows.find((a) => a.isDefault)?.id ?? rows[0]?.id ?? null);
      })
      .catch(() => setAddresses([]));
  }, []);

  const session = typeof window === "undefined" ? null : readSession();
  const subtotal = cartTotal(cart);

  // The invoice the customer is about to accept, priced by the same pipeline
  // that will price the order. Shown before the confirm button, not after.
  const loadInvoice = useCallback(() => {
    const current = readSession();
    if (!current || !cart || !addressId) return;
    void apiFetch<Invoice>("/orders/quote", {
      method: "POST",
      token: current.accessToken,
      body: {
        merchantSlug: cart.merchantSlug,
        addressId,
        items: cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        paymentMethod: "CASH_ON_DELIVERY",
      },
    })
      .then(setInvoice)
      .catch(() => setInvoice(null));
  }, [cart, addressId]);

  useEffect(loadInvoice, [loadInvoice]);

  async function placeOrder() {
    if (!cart || !addressId) return;
    const current = readSession();
    if (!current) {
      router.push("/account");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const order = await apiFetch<OrderRow>("/orders", {
        method: "POST",
        token: current.accessToken,
        body: {
          merchantSlug: cart.merchantSlug,
          addressId,
          items: cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
          paymentMethod: "CASH_ON_DELIVERY",
          customerNote: note || undefined,
        },
      });
      writeCart(null);
      router.push(`/orders/${order.id}`);
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : "تعذر إنشاء الطلب");
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return (
      <main className="px-4 pt-6">
        <h1 className="mb-2 text-xl font-extrabold">تأكيد الطلب</h1>
        <p className="mb-4 text-sm text-ink-500">سجّل الدخول أو أنشئ حسابًا لإتمام الطلب.</p>
        <Link href="/account" className="flex h-12 items-center justify-center rounded-2xl bg-brand-600 text-sm font-bold text-ink-900">
          تسجيل الدخول
        </Link>
        <BottomNav />
      </main>
    );
  }

  return (
    <main className="px-4 pt-6">
      <h1 className="mb-4 text-xl font-extrabold">تأكيد الطلب</h1>

      <h2 className="mb-2 text-sm font-bold">عنوان التوصيل</h2>
      {addresses.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-ink-300 p-4 text-xs text-ink-500">
          لا يوجد عنوان محفوظ. أضف عنوانًا من صفحة حسابي.
        </p>
      ) : (
        <ul className="space-y-2">
          {addresses.map((address) => (
            <li key={address.id}>
              <button
                onClick={() => setAddressId(address.id)}
                className={`w-full rounded-2xl border p-3 text-right ${
                  addressId === address.id ? "border-brand-500 bg-brand-50" : "border-ink-100"
                }`}
              >
                <p className="text-sm font-bold">{address.label} · {address.area.nameAr}</p>
                <p className="text-xs text-ink-500">{address.street} — {address.phone}</p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-2 mt-5 text-sm font-bold">طريقة الدفع</h2>
      <div className="rounded-2xl border border-brand-500 bg-brand-50 p-3">
        <p className="text-sm font-bold text-accent-700">الدفع عند الاستلام</p>
        <p className="text-xs text-ink-500">جهّز المبلغ نقدًا للمندوب</p>
      </div>
      <div className="mt-2 rounded-2xl border border-ink-100 p-3 opacity-60">
        <p className="text-sm font-bold">بطاقة / محفظة</p>
        <p className="text-xs text-ink-500">غير مفعّلة في هذه المرحلة</p>
      </div>

      <h2 className="mb-2 mt-5 text-sm font-bold">ملاحظة للمتجر</h2>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="مثال: بدون بصل"
        className="w-full rounded-2xl border border-ink-300 p-3 text-sm outline-none focus:border-brand-500"
      />

      <h2 className="mb-2 mt-5 text-sm font-bold">الفاتورة</h2>
      <div className="rounded-2xl bg-sand-50 p-4 text-sm">
        {(invoice?.items ?? cart?.lines.map((l) => ({
          productId: l.productId,
          nameAr: l.nameAr,
          quantity: l.quantity,
          lineTotalMinor: l.priceMinor * l.quantity,
        })) ?? []).map((item) => (
          <div key={item.productId} className="flex justify-between border-b border-white/60 py-1.5">
            <span className="text-ink-700">
              {item.nameAr} <span className="text-ink-400">× {item.quantity}</span>
            </span>
            <Price minor={item.lineTotalMinor} locale="ar" />
          </div>
        ))}

        {invoice?.deliveryLine ? (
          <div className="flex justify-between border-b border-white/60 py-1.5">
            <span className="text-ink-700">{invoice.deliveryLine.labelAr}</span>
            <Price minor={invoice.deliveryLine.amountMinor} locale="ar" />
          </div>
        ) : (
          <div className="flex justify-between py-1.5">
            <span className="text-ink-500">التوصيل</span>
            <span className="text-xs text-ink-500">يُحسب حسب المنطقة</span>
          </div>
        )}

        {(invoice?.lines ?? []).map((line) => (
          <div key={line.kind} className="flex justify-between border-b border-white/60 py-1.5">
            <span className="text-ink-700">{line.labelAr}</span>
            <Price minor={line.customerMinor} locale="ar" />
          </div>
        ))}

        <div className="mt-2 flex justify-between text-base font-black">
          <span>الإجمالي</span>
          <Price minor={invoice?.customerTotalMinor ?? subtotal} locale="ar" />
        </div>

        {invoice && invoice.unconfigured.length > 0 ? (
          <p className="mt-2 text-[10px] text-ink-500">
            لا تُضاف أي رسوم أخرى: {invoice.unconfigured.length} من أنواع الرسوم غير مُعرّفة في النظام بعد.
          </p>
        ) : null}
      </div>

      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

      <button
        onClick={placeOrder}
        disabled={busy || !addressId || !cart}
        className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300"
      >
        {busy ? "جاري التأكيد…" : "تأكيد الطلب — دفع عند الاستلام"}
      </button>
      <BottomNav />
    </main>
  );
}
