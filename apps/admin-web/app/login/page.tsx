"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { API_URL, saveSession } from "@/lib/api";

/**
 * One screen, two kinds of account: the owner signs in with a phone number,
 * staff with an email. Staff never get merchant or customer access.
 */
export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("+201200000009");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const isStaff = identifier.includes("@");
    try {
      const res = await fetch(`${API_URL}${isStaff ? "/auth/staff/login" : "/auth/login"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(isStaff ? { email: identifier, password } : { phone: identifier, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "تعذر تسجيل الدخول");
      if (isStaff) {
        // No token is stored: the API set an httpOnly cookie.
        saveSession({
          name: body.staff.fullName,
          permissions: body.staff.permissions,
          kind: "staff",
        });
      } else {
        saveSession({ name: body.user.fullName, permissions: ["*"], kind: "owner" });
      }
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
        <h1 className="text-2xl font-black">Gari Go · الإدارة</h1>
        <p className="text-sm text-ink-500">المالك برقم الموبايل · الموظف بالإيميل</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input
          className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="01xxxxxxxxx أو name@garigo.com"
        />
        <input
          className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="كلمة السر"
        />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button disabled={busy} className="h-12 w-full rounded-xl bg-ink-900 text-sm font-bold text-white disabled:bg-ink-300">
          {busy ? "…" : "دخول"}
        </button>
      </form>
    </main>
  );
}
