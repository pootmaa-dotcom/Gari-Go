"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, Price } from "@gari-go/ui-web";
import { apiFetch, type CategoryRow, type ProductRow } from "@/lib/api";
import { Shell } from "@/components/shell";

interface Draft {
  id?: string;
  nameAr: string;
  nameEn: string;
  price: string;
  stock: string;
  categoryId: string;
  imageUrl?: string | null;
}

const EMPTY: Draft = { nameAr: "", nameEn: "", price: "", stock: "0", categoryId: "" };

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<ProductRow[]>("/merchant/products").then(setProducts).catch(() => setProducts([]));
    void apiFetch<CategoryRow[]>("/merchant/categories").then(setCategories).catch(() => setCategories([]));
  }, []);
  useEffect(load, [load]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const priceMinor = Math.round(Number(draft.price) * 100);
      if (!Number.isFinite(priceMinor) || priceMinor <= 0) throw new Error("أدخل سعرًا صحيحًا");
      const body = {
        nameAr: draft.nameAr,
        nameEn: draft.nameEn || draft.nameAr,
        priceMinor,
        stockQty: Number(draft.stock || 0),
        trackStock: true,
        status: "ACTIVE",
        categoryId: draft.categoryId || undefined,
      };
      let productId = draft.id;
      if (draft.id) {
        await apiFetch(`/merchant/products/${draft.id}`, { method: "PATCH", body });
      } else {
        const created = await apiFetch<{ id: string }>("/merchant/products", { method: "POST", body });
        productId = created.id;
      }
      if (photo && productId) {
        await apiFetch(`/merchant/products/${productId}/image`, { method: "POST", body: { dataUrl: photo } });
      }
      setDraft(null);
      setPhoto(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  function pickPhoto(file: File) {
    const reader = new FileReader();
    reader.onload = () => setPhoto(String(reader.result));
    reader.readAsDataURL(file);
  }

  return (
    <Shell title={`المنتجات (${products.length})`}>
      <button
        onClick={() => {
          setDraft({ ...EMPTY });
          setPhoto(null);
        }}
        className="mb-3 h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900"
      >
        + منتج جديد
      </button>

      <div className="space-y-2">
        {products.map((product) => (
          <div key={product.id} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-card">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-sand-100 text-accent-700">
              <Icon name="plate" size={22} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{product.nameAr}</p>
              <p className="text-[11px] text-ink-500">
                {product.categoryNameAr ?? "بدون قسم"} · مخزون {product.stockQty}
              </p>
              <Price minor={product.priceMinor} locale="ar" />
            </div>
            <button
              onClick={() => {
                setDraft({
                  id: product.id,
                  nameAr: product.nameAr,
                  nameEn: product.nameEn,
                  price: (product.priceMinor / 100).toFixed(2),
                  stock: String(product.stockQty),
                  categoryId: "",
                });
                setPhoto(null);
              }}
              className="rounded-lg bg-ink-100 px-3 py-1.5 text-[11px] font-bold"
            >
              تعديل
            </button>
          </div>
        ))}
      </div>

      {draft ? (
        <div className="fixed inset-0 z-50 flex items-end bg-ink-900/40">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">{draft.id ? "تعديل منتج" : "منتج جديد"}</h3>
              <button onClick={() => setDraft(null)} className="text-ink-500">✕</button>
            </div>
            <div className="space-y-2.5">
              <input className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="الاسم بالعربي" value={draft.nameAr} onChange={(e) => setDraft({ ...draft, nameAr: e.target.value })} />
              <input className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="الاسم بالإنجليزية" value={draft.nameEn} onChange={(e) => setDraft({ ...draft, nameEn: e.target.value })} />
              <div className="flex gap-2">
                <input className="h-11 flex-1 rounded-xl border border-ink-300 px-3 text-sm" placeholder="السعر (ج.م)" inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
                <input className="h-11 w-28 rounded-xl border border-ink-300 px-3 text-sm" placeholder="المخزون" inputMode="numeric" value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: e.target.value })} />
              </div>
              <select className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
                <option value="">بدون قسم</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.nameAr}</option>
                ))}
              </select>

              <div className="rounded-xl border border-dashed border-ink-300 p-3 text-center">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="preview" className="mx-auto h-24 rounded-lg object-cover" />
                ) : (
                  <p className="text-xs text-ink-500">صورة المنتج</p>
                )}
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])} />
                <button onClick={() => fileRef.current?.click()} className="mt-2 rounded-lg bg-ink-100 px-3 py-1.5 text-[11px] font-bold">
                  اختيار صورة
                </button>
              </div>

              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <button disabled={busy} onClick={save} className="h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
                {busy ? "جاري الحفظ…" : "حفظ"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Shell>
  );
}
