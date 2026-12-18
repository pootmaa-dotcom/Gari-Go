"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon, Price } from "@gari-go/ui-web";
import { addLine, cartCount, cartTotal, useCart } from "@/lib/cart";
import type { Storefront } from "@/lib/api";
import { useAreaStatus } from "@/lib/area";

export function Menu({ store }: { store: Storefront }) {
  const [added, setAdded] = useState<string | null>(null);
  const cart = useCart();
  const area = useAreaStatus();
  const count = cartCount(cart);
  const total = cartTotal(cart);
  const sameStore = !cart || cart.merchantSlug === store.slug;
  const orderingBlocked = area.closed;

  const categories = store.categories.length > 0 ? store.categories : [{ id: "all", nameAr: "الكل", nameEn: "All" }];

  return (
    <section className="px-4 pt-4">
      {orderingBlocked ? (
        <p className="mb-3 rounded-2xl bg-danger/10 px-3 py-3 text-[11px] font-bold leading-relaxed text-danger">
          {area.reason} — لا يمكن الطلب من هذه المنطقة حاليًا. اختر منطقة أخرى من الصفحة الرئيسية.
        </p>
      ) : null}
      <div className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4">
        {categories.map((c) => (
          <span key={c.id} className="whitespace-nowrap rounded-full bg-sand-50 px-3 py-1.5 text-xs font-bold text-ink-700">
            {c.nameAr}
          </span>
        ))}
      </div>

      <div className="space-y-2.5">
        {store.products.map((product) => (
          <div key={product.id} className="flex items-center gap-3 rounded-2xl border border-ink-100 p-3">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-sand-100 text-accent-700">
              <Icon name="plate" size={26} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink-900">{product.nameAr}</p>
              <p className="truncate text-[11px] text-ink-500">{product.nameEn}</p>
              <div className="mt-1">
                <Price minor={product.priceMinor} locale="ar" />
              </div>
            </div>
            <button
              disabled={!product.inStock || !sameStore || orderingBlocked}
              onClick={() => {
                addLine(
                  { slug: store.slug, nameAr: store.nameAr },
                  { productId: product.id, nameAr: product.nameAr, priceMinor: product.priceMinor, quantity: 1 },
                );
                setAdded(product.id);
                setTimeout(() => setAdded(null), 1200);
              }}
              className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-ink-900 disabled:bg-ink-300"
            >
              {orderingBlocked
                ? "مقفول"
                : added === product.id
                  ? "تمت الإضافة"
                  : product.inStock
                    ? "أضف +"
                    : "غير متاح"}
            </button>
          </div>
        ))}
      </div>

      {count > 0 && sameStore ? (
        <div className="fixed inset-x-0 bottom-16 z-30 mx-auto max-w-[480px] px-4">
          <Link
            href="/cart"
            className="flex items-center justify-between rounded-2xl bg-ink-900 px-4 py-3 text-white shadow-float"
          >
            <span className="text-sm font-bold">
              {count} عنصر · <Price minor={total} locale="ar" />
            </span>
            <span className="rounded-xl bg-brand-500 px-3 py-1.5 text-xs font-bold">عرض السلة</span>
          </Link>
        </div>
      ) : null}
    </section>
  );
}
