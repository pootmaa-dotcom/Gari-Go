"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { API_URL, saveSession } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A password set by support is temporary: the API refuses to sign the driver
  // in and returns a change ticket until they choose their own.
  const [changeToken, setChangeToken] = useState<string | null>(null);
  const [next, setNext] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(Array.isArray(body.message) ? body.message.join(", ") : (body.message ?? "تعذر تسجيل الدخول"));
      if (body.mustChangePassword) {
        setChangeToken(body.changeToken);
        return;
      }
      if (body.user?.role !== "DRIVER") throw new Error("هذا التطبيق للمندوبين فقط");
      // No token is kept here: the API set an httpOnly cookie.
      saveSession({ name: body.user.fullName, phone: body.user.phone });
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function submitChange(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/auth/password/forced`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ changeToken, newPassword: next }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "تعذر تغيير كلمة السر");
      if (body.user?.role !== "DRIVER") throw new Error("هذا التطبيق للمندوبين فقط");
      saveSession({ name: body.user.fullName, phone: body.user.phone });
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[480px] flex-col justify-center px-5">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-black">Gari Go · مندوب</h1>
        <p className="text-sm text-ink-500">دخول برقم الموبايل</p>
      </div>
      {changeToken ? (
        <form onSubmit={submitChange} className="space-y-3">
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            كلمة السر الحالية عيّنها لك الدعم، فاختر كلمة سر خاصة بك للمتابعة.
          </p>
          <input
            className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            dir="ltr"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="كلمة السر الجديدة"
          />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button disabled={busy || next.length < 8} className="h-12 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500">
            {busy ? "…" : "حفظ ومتابعة"}
          </button>
        </form>
      ) : (
      <form onSubmit={submit} className="space-y-3">
        <input
          className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="01xxxxxxxxx"
          inputMode="tel"
        />
        <input
          className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="كلمة السر"
        />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button disabled={busy} className="h-12 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500">
          {busy ? "…" : "دخول"}
        </button>
      </form>
      )}
    </main>
  );
}
