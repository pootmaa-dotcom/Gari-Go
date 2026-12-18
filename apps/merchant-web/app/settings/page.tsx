"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, type Settings } from "@/lib/api";
import { Shell } from "@/components/shell";

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiFetch<Settings>("/merchant/settings").then(setSettings).catch(() => setSettings(null));
  }, []);
  useEffect(load, [load]);

  async function save() {
    if (!settings) return;
    setBusy(true);
    try {
      await apiFetch("/merchant/settings", {
        method: "PATCH",
        body: {
          isOpen: settings.isOpen,
          prepTimeMinutes: settings.prepTimeMinutes,
          deliveryFeeMinor: settings.deliveryFeeMinor,
          minOrderMinor: settings.minOrderMinor,
        },
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!settings) {
    return (
      <Shell title="إعدادات المتجر">
        <p className="text-sm text-ink-500">جاري التحميل…</p>
      </Shell>
    );
  }

  return (
    <Shell title="إعدادات المتجر">
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-card">
          <div>
            <p className="text-sm font-bold">المتجر مفتوح</p>
            <p className="text-[11px] text-ink-500">أوقف الاستقبال مؤقتًا عند الإغلاق</p>
          </div>
          <button
            onClick={() => setSettings({ ...settings, isOpen: !settings.isOpen })}
            className={`h-8 w-14 rounded-full p-1 transition ${settings.isOpen ? "bg-success" : "bg-ink-300"}`}
          >
            <span className={`block h-6 w-6 rounded-full bg-white transition ${settings.isOpen ? "translate-x-0" : "translate-x-6"}`} />
          </button>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card">
          <label className="mb-1 block text-sm font-bold">وقت التحضير (دقيقة)</label>
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            inputMode="numeric"
            value={settings.prepTimeMinutes}
            onChange={(e) => setSettings({ ...settings, prepTimeMinutes: Number(e.target.value || 0) })}
          />
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card">
          <label className="mb-1 block text-sm font-bold">رسوم التوصيل (ج.م)</label>
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            inputMode="decimal"
            value={(settings.deliveryFeeMinor / 100).toFixed(2)}
            onChange={(e) => setSettings({ ...settings, deliveryFeeMinor: Math.round(Number(e.target.value || 0) * 100) })}
          />
          <label className="mb-1 mt-3 block text-sm font-bold">أقل قيمة للطلب (ج.م)</label>
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            inputMode="decimal"
            value={(settings.minOrderMinor / 100).toFixed(2)}
            onChange={(e) => setSettings({ ...settings, minOrderMinor: Math.round(Number(e.target.value || 0) * 100) })}
          />
        </div>

        <button disabled={busy} onClick={save} className="h-12 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
          {saved ? "تم الحفظ ✓" : busy ? "…" : "حفظ الإعدادات"}
        </button>
      </div>
    </Shell>
  );
}
