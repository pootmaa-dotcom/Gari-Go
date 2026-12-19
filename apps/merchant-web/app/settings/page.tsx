"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, clearSession, clearTokens, type Settings } from "@/lib/api";
import { Shell } from "@/components/shell";

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  // Changing a password ends every session for the account, this one included,
  // so the screen signs the person out and sends them back to sign in.
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState(false);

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

  async function changePassword() {
    setPwError(null);
    if (next !== confirm) {
      setPwError("الكلمتان غير متطابقتين");
      return;
    }
    setPwBusy(true);
    try {
      await apiFetch("/auth/password", {
        method: "POST",
        body: { currentPassword: current, newPassword: next },
      });
      setPwDone(true);
      clearTokens();
      clearSession();
      setTimeout(() => router.replace("/login"), 1200);
    } catch (e) {
      setPwError(e instanceof Error ? e.message : "تعذر تغيير كلمة السر");
    } finally {
      setPwBusy(false);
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

        <div className="rounded-2xl bg-white p-4 shadow-card">
          <p className="text-sm font-bold">كلمة السر</p>
          <p className="mb-2 text-[11px] text-ink-500">
            تغييرها ينهي كل الجلسات المفتوحة لحسابك، ومنها هذه، وتسجيل الدخول من جديد بكلمة السر الجديدة.
          </p>
          <input
            className="mb-2 h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            dir="ltr"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            placeholder="كلمة السر الحالية"
          />
          <input
            className="mb-2 h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            dir="ltr"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="كلمة السر الجديدة"
          />
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            dir="ltr"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="تأكيد كلمة السر الجديدة"
          />
          {pwError ? <p className="mt-2 text-xs font-semibold text-danger">{pwError}</p> : null}
          {pwDone ? <p className="mt-2 text-xs font-semibold text-success">تم التغيير. سجّل الدخول بكلمة السر الجديدة.</p> : null}
          <button
            disabled={pwBusy || next.length < 8 || current.length === 0}
            onClick={changePassword}
            className="mt-3 h-11 w-full rounded-xl bg-ink-900 text-sm font-bold text-white disabled:bg-ink-300"
          >
            {pwBusy ? "…" : "تغيير كلمة السر"}
          </button>
        </div>
      </div>
    </Shell>
  );
}
