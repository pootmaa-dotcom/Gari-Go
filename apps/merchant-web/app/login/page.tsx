"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@gari-go/ui-web";
import { API_URL, saveSession, setTokens } from "@/lib/api";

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
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "تعذر تسجيل الدخول");
      const merchantId = body.user?.merchantIds?.[0];
      if (!merchantId) throw new Error("هذا الحساب غير مرتبط بمتجر");
      // Bearer tokens: this console is served from a different site than the
      // API, where its SameSite=Lax session cookie is never sent.
      setTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken });
      saveSession({ merchantId, name: body.user.fullName });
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
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-ink-900">
          <Icon name="store" size={26} />
        </div>
        <h1 className="text-2xl font-black">جاري جو</h1>
        <p className="text-sm text-ink-500">لوحة التاجر</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل" inputMode="tel" />
        <input className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="كلمة السر" />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button disabled={busy} className="h-12 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
          {busy ? "…" : "دخول"}
        </button>
      </form>
    </main>
  );
}
