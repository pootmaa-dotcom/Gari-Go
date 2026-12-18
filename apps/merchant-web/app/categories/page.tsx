"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, type CategoryRow } from "@/lib/api";
import { Shell } from "@/components/shell";

export default function CategoriesPage() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiFetch<CategoryRow[]>("/merchant/categories").then(setCategories).catch(() => setCategories([]));
  }, []);
  useEffect(load, [load]);

  async function add() {
    if (!nameAr.trim()) return;
    setBusy(true);
    try {
      await apiFetch("/merchant/categories", { method: "POST", body: { nameAr, nameEn: nameEn || nameAr } });
      setNameAr("");
      setNameEn("");
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="أقسام المتجر">
      <div className="mb-3 space-y-2 rounded-2xl bg-white p-3 shadow-card">
        <input className="h-10 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="اسم القسم بالعربي" value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
        <input className="h-10 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="Category name in English" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
        <button disabled={busy} onClick={add} className="h-10 w-full rounded-xl bg-brand-600 text-xs font-bold text-ink-900 disabled:bg-ink-300">
          إضافة قسم
        </button>
      </div>

      <div className="space-y-2">
        {categories.map((c) => (
          <div key={c.id} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-card">
            <div>
              <p className="text-sm font-bold">{c.nameAr}</p>
              <p className="text-[11px] text-ink-500">{c.nameEn}</p>
            </div>
            <span className="rounded-full bg-sand-50 px-2.5 py-1 text-[11px] font-bold text-ink-700">{c.productCount} منتج</span>
          </div>
        ))}
      </div>
    </Shell>
  );
}
