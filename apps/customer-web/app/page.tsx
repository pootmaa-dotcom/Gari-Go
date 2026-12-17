import Link from "next/link";
import { Icon, Price } from "@gari-go/ui-web";
import { apiFetch, type MerchantSummary } from "@/lib/api";
import { LocationBanner } from "@/components/location-banner";
import { BottomNav } from "@/components/bottom-nav";

export const dynamic = "force-dynamic";

interface CategoryChip {
  nameAr: string;
  nameEn: string;
  productCount: number;
}

export default async function HomePage() {
  let merchants: MerchantSummary[] = [];
  let categories: CategoryChip[] = [];
  try {
    const [m, c] = await Promise.all([
      apiFetch<{ merchants: MerchantSummary[] }>("/catalog/merchants?governorate=19"),
      apiFetch<{ categories: CategoryChip[] }>("/catalog/categories?governorate=19"),
    ]);
    merchants = m.merchants;
    categories = c.categories;
  } catch {
    merchants = [];
  }

  return (
    <main>
      <header className="bg-brand-600 px-5 pb-8 pt-6 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-white/80">سوهاج · المنشأة</p>
            <h1 className="mt-0.5 text-2xl font-black">جاري جو</h1>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold">توصيل ٣٠ دقيقة</span>
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-ink-500 shadow-card">
          <Icon name="basket" size={18} className="text-ink-500" />
          <span className="text-sm">ابحث عن متجر أو منتج…</span>
        </div>
      </header>

      <LocationBanner />
      <section className="-mt-4 rounded-t-3xl bg-white px-5 pt-5">
        <h2 className="mb-3 text-base font-bold">تصفح الأقسام</h2>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
          {categories.length === 0 ? (
            <p className="text-sm text-ink-500">لا توجد أقسام بعد</p>
          ) : (
            categories.map((c) => (
              <div key={c.nameEn} className="min-w-[92px] rounded-2xl bg-sand-50 p-3 text-center">
                <div className="mx-auto mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                  <Icon name="basket" size={20} />
                </div>
                <p className="text-xs font-bold text-ink-900">{c.nameAr}</p>
                <p className="text-[11px] text-ink-500">{c.productCount} منتج</p>
              </div>
            ))
          )}
        </div>

        <h2 className="mb-3 mt-6 text-base font-bold">متاجر قريبة منك</h2>
        <div className="space-y-3">
          {merchants.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-ink-300 p-6 text-center text-sm text-ink-500">
              لا توجد متاجر متاحة الآن
            </p>
          ) : (
            merchants.map((merchant) => (
              <Link
                key={merchant.id}
                href={`/merchants/${merchant.slug}`}
                className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-3 shadow-card"
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                  <Icon name="store" size={28} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink-900">{merchant.nameAr}</p>
                  <p className="truncate text-xs text-ink-500">{merchant.nameEn}</p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-500">
                    {merchant.rating !== null ? <span>★ {merchant.rating.toFixed(1)}</span> : <span>جديد</span>}
                    <span>·</span>
                    <span>
                      التوصيل <Price minor={merchant.deliveryFeeMinor} locale="ar" />
                    </span>
                  </div>
                </div>
                <span className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700">اطلب</span>
              </Link>
            ))
          )}
        </div>
      </section>
      <BottomNav />
    </main>
  );
}
