import { apiFetch, type Storefront } from "@/lib/api";
import { BottomNav } from "@/components/bottom-nav";
import { Menu } from "./menu";

export const dynamic = "force-dynamic";

export default async function MerchantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let store: Storefront | null = null;
  try {
    store = await apiFetch<Storefront>(`/catalog/merchants/${slug}`);
  } catch {
    store = null;
  }

  if (!store) {
    return (
      <main className="p-6">
        <p className="rounded-2xl border border-dashed border-ink-300 p-8 text-center text-sm text-ink-500">
          المتجر غير موجود
        </p>
        <BottomNav />
      </main>
    );
  }

  return (
    <main>
      <header className="bg-brand-600 px-5 pb-6 pt-6 text-ink-900">
        <p className="text-xs text-white/80">متجر</p>
        <h1 className="text-2xl font-black">{store.nameAr}</h1>
        <p className="text-xs text-white/80">{store.nameEn}</p>
        <div className="mt-2 flex items-center gap-3 text-xs text-white/90">
          {store.rating !== null ? <span>★ {store.rating.toFixed(1)}</span> : <span>متجر جديد</span>}
          <span>· توصيل 30–45 دقيقة</span>
        </div>
      </header>
      <Menu store={store} />
      <BottomNav />
    </main>
  );
}
