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

  return (
    <main className="mx-auto flex min-h-screen max-w-[480px] flex-col justify-center px-5">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-black">Gari Go · مندوب</h1>
        <p className="text-sm text-ink-500">دخول برقم الموبايل</p>
      </div>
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
    </main>
  );
}
