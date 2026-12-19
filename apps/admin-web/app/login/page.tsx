"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { API_URL, saveSession } from "@/lib/api";

/**
 * One screen, two kinds of account: the owner signs in with a phone number,
 * staff with an email. Staff never get merchant or customer access.
 *
 * A third state exists because a password can be set by someone else: the API
 * then refuses to sign the person in and hands back a change ticket instead, so
 * this screen asks for a new password before it lets them in. That is what
 * makes an admin reset temporary instead of permanent.
 */
export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState<{ token: string; staff: boolean } | null>(null);
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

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
      if (body.mustChangePassword) {
        setChange({ token: body.changeToken, staff: isStaff });
        return;
      }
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

  async function submitChange(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!change) return;
    if (next !== confirm) {
      setError("الكلمتان غير متطابقتين");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}${change.staff ? "/auth/staff/password/forced" : "/auth/password/forced"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ changeToken: change.token, newPassword: next }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "تعذر تغيير كلمة السر");
      if (change.staff) {
        saveSession({ name: body.staff.fullName, permissions: body.staff.permissions, kind: "staff" });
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

      {change ? (
        <form onSubmit={submitChange} className="space-y-3">
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            كلمة السر الحالية عيّنها لك شخص آخر، فاختر كلمة سر خاصة بك للمتابعة.
          </p>
          <input
            className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="كلمة السر الجديدة"
            dir="ltr"
          />
          <input
            className="h-12 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="تأكيد كلمة السر"
            dir="ltr"
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button disabled={busy || next.length < 8} className="h-12 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
            {busy ? "…" : "حفظ ومتابعة"}
          </button>
        </form>
      ) : (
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
      )}
    </main>
  );
}
