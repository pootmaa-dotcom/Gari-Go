import { Card, EmptyState, Price } from "@gari-go/ui-web";
import { listMerchants } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const merchants = await listMerchants(19);

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <header className="mb-8">
        <p className="text-sm font-semibold text-brand-600">سوهاج والمنشأة</p>
        <h1 className="mt-1 text-3xl font-extrabold">جاري جو</h1>
        <p className="mt-2 text-ink-500">
          اطلب من المحلات القريبة منك، دفع عند الاستلام أو بالكارت.
        </p>
      </header>

      {merchants.length === 0 ? (
        <EmptyState
          title="لا يوجد متاحون الآن"
          description="الـ API غير متاح أو لا يوجد متجر مفعّل في هذه المحافظة بعد."
        />
      ) : (
        <section className="grid gap-4 sm:grid-cols-2">
          {merchants.map((merchant) => (
            <Card key={merchant.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{merchant.nameAr}</h2>
                  <p className="text-sm text-ink-500">{merchant.nameEn}</p>
                </div>
                {merchant.rating !== null ? (
                  <span className="rounded-full bg-sand-100 px-2 py-1 text-xs font-semibold text-sand-500">
                    ★ {merchant.rating.toFixed(1)}
                  </span>
                ) : null}
              </div>
              <p className="mt-4 text-sm text-ink-500">
                التوصيل: <Price minor={merchant.deliveryFeeMinor} locale="ar" />
              </p>
              <a
                className="mt-4 inline-flex h-10 items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white"
                href={`/merchants/${merchant.slug}`}
              >
                تصفح المتجر
              </a>
            </Card>
          ))}
        </section>
      )}
    </main>
  );
}
