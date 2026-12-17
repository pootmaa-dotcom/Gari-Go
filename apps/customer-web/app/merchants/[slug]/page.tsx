import { Card, EmptyState, Price } from "@gari-go/ui-web";
import { API_URL } from "@/lib/api";

export const dynamic = "force-dynamic";

interface Storefront {
  nameAr: string;
  nameEn: string;
  products: Array<{ id: string; nameAr: string; nameEn: string; priceMinor: number; inStock: boolean }>;
}

async function loadStorefront(slug: string): Promise<Storefront | null> {
  try {
    const res = await fetch(`${API_URL}/catalog/merchants/${slug}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Storefront;
  } catch {
    return null;
  }
}

export default async function MerchantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await loadStorefront(slug);

  if (!store) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <EmptyState title="المتجر غير موجود" description="تأكد من الرابط أو جرّب متجرًا آخر." />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-extrabold">{store.nameAr}</h1>
      <p className="mb-6 text-sm text-ink-500">{store.nameEn}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {store.products.map((product) => (
          <Card key={product.id}>
            <p className="font-semibold">{product.nameAr}</p>
            <p className="text-sm text-ink-500">{product.nameEn}</p>
            <div className="mt-3 flex items-center justify-between">
              <Price minor={product.priceMinor} locale="ar" />
              <span className="text-xs text-ink-500">{product.inStock ? "متاح" : "غير متاح"}</span>
            </div>
          </Card>
        ))}
      </div>
    </main>
  );
}
