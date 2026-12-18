"use client";
import Link from "next/link";
import { Price } from "@gari-go/ui-web";
import { cartTotal, readCart, setQuantity, useCart } from "@/lib/cart";
import { BottomNav } from "@/components/bottom-nav";

export default function CartPage() {
  const cart = useCart();
  const total = cartTotal(cart);

  return (
    <main className="px-4 pt-6">
      <h1 className="mb-1 text-xl font-extrabold">سلة الطلب</h1>
      <p className="mb-4 text-sm text-ink-500">{cart ? cart.merchantNameAr : "السلة فاضية"}</p>

      {!cart || cart.lines.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ink-300 p-8 text-center">
          <p className="text-sm font-bold text-ink-900">السلة فاضية</p>
          <p className="mt-1 text-xs text-ink-500">اختر متجرًا وأضف منتجات</p>
          <Link href="/" className="mt-4 inline-flex rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-ink-900">
            تصفح المتاجر
          </Link>
        </div>
      ) : (
        <>
          <ul className="space-y-2">
            {cart.lines.map((line) => (
              <li key={line.productId} className="flex items-center gap-3 rounded-2xl border border-ink-100 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{line.nameAr}</p>
                  <Price minor={line.priceMinor} locale="ar" />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setQuantity(line.productId, line.quantity - 1)}
                    className="h-8 w-8 rounded-lg bg-ink-100 text-lg leading-none"
                  >
                    −
                  </button>
                  <span className="w-6 text-center text-sm font-bold">{line.quantity}</span>
                  <button
                    onClick={() => setQuantity(line.productId, line.quantity + 1)}
                    className="h-8 w-8 rounded-lg bg-accent-50 text-lg leading-none text-accent-700"
                  >
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-2xl bg-sand-50 p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-500">الإجمالي قبل التوصيل</span>
              <Price minor={total} locale="ar" />
            </div>
            <p className="mt-1 text-[11px] text-ink-500">رسوم التوصيل تُحسب حسب المنطقة عند تأكيد الطلب</p>
          </div>

          <Link
            href="/checkout"
            className="mt-4 flex h-12 items-center justify-center rounded-2xl bg-brand-600 text-sm font-bold text-ink-900"
          >
            متابعة الطلب
          </Link>
          <button
            onClick={() => {
              window.localStorage.removeItem("gari-go.cart");
              window.dispatchEvent(new Event("gari-go:cart"));
              void readCart();
            }}
            className="mt-2 w-full text-center text-xs text-ink-500 underline"
          >
            تفريغ السلة
          </button>
        </>
      )}
      <BottomNav />
    </main>
  );
}
