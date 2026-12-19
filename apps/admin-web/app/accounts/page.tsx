"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, readSession } from "@/lib/api";
import { can } from "@/lib/permissions";
import { Shell } from "@/components/shell";

/**
 * Account administration.
 *
 * One list of everyone who can sign in, customers and staff alike, with the
 * three things support is allowed to do: set a password, activate or deactivate
 * the account, and clear a lockout. The password that support sets is temporary
 * by construction: the API flags the account, and the person has to choose their
 * own before they get a session.
 */

interface AccountRow {
  kind: "user" | "staff";
  id: string;
  name: string;
  identifier: string;
  role: string;
  isActive: boolean;
  isLocked: boolean;
  lockedUntil: string | null;
  failedLoginCount: number;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

const ROLE_AR: Record<string, string> = {
  CUSTOMER: "زبون",
  MERCHANT_USER: "تاجر",
  DRIVER: "مندوب",
  ADMIN: "إدارة",
  SUPPORT: "دعم",
  "orders-clerk": "موظف طلبات",
  "merchant-reviewer": "مراجع متاجر",
  support: "دعم فني",
  accountant: "محاسب",
};

function when(iso: string | null): string {
  if (!iso) return "لم يدخل بعد";
  return new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
}

export default function AccountsPage() {
  const [session, setSession] = useState<ReturnType<typeof readSession>>(null);
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"" | "user" | "staff">("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<AccountRow | null>(null);
  const [tempPassword, setTempPassword] = useState("");

  const canManage = can(session, "ACCOUNTS_MANAGE");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (kind) params.set("kind", kind);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    const data = await apiFetch<AccountRow[]>(`/admin/accounts${suffix}`);
    setRows(data);
  }, [query, kind]);

  useEffect(() => {
    setSession(readSession());
  }, []);

  useEffect(() => {
    void load().catch((e: unknown) => setError(e instanceof Error ? e.message : "تعذر تحميل الحسابات"));
  }, [load]);

  async function act(row: AccountRow, path: string, body?: unknown) {
    setBusy(row.id);
    setError(null);
    setNote(null);
    try {
      await apiFetch(`/admin/accounts/${row.kind}/${row.id}/${path}`, { method: "POST", body });
      await load();
      setNote("تم");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تنفيذ الإجراء");
    } finally {
      setBusy(null);
    }
  }

  async function submitReset() {
    if (!resetFor) return;
    setBusy(resetFor.id);
    setError(null);
    setNote(null);
    try {
      await apiFetch(`/admin/accounts/${resetFor.kind}/${resetFor.id}/password`, {
        method: "POST",
        body: { newPassword: tempPassword },
      });
      setNote(
        `تم تعيين كلمة سر مؤقتة لـ ${resetFor.name}. عليه اختيار كلمة سر جديدة عند أول دخول، وكل جلساته السابقة انتهت.`,
      );
      setResetFor(null);
      setTempPassword("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تعيين كلمة السر");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Shell title={`الحسابات (${rows.length})`}>
      <div className="mb-3 flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث بالاسم أو رقم الموبايل أو الإيميل"
          className="h-11 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-sm"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as "" | "user" | "staff")}
          className="h-11 rounded-xl border border-ink-200 bg-white px-2 text-sm"
        >
          <option value="">الكل</option>
          <option value="user">عملاء وتجار</option>
          <option value="staff">موظفون</option>
        </select>
      </div>

      {note ? <p className="mb-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{note}</p> : null}
      {error ? <p className="mb-2 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">{error}</p> : null}

      <div className="space-y-2">
        {rows.map((row) => (
          <div key={`${row.kind}-${row.id}`} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{row.name}</p>
                <p className="text-[11px] text-ink-500" dir="ltr">
                  {row.identifier}
                </p>
                <p className="mt-1 text-[10px] text-ink-500">
                  آخر دخول: {when(row.lastLoginAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold text-ink-700">
                  {ROLE_AR[row.role] ?? row.role}
                  {row.kind === "staff" ? " · موظف" : ""}
                </span>
                <div className="flex flex-wrap justify-end gap-1">
                  {row.isActive ? null : (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">موقوف</span>
                  )}
                  {row.isLocked ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">مقفل</span>
                  ) : null}
                  {row.mustChangePassword ? (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                      ينتظر تغيير كلمة السر
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {canManage ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  disabled={busy === row.id}
                  onClick={() => {
                    setResetFor(row);
                    setTempPassword("");
                    setNote(null);
                    setError(null);
                  }}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-ink-900 disabled:opacity-50"
                >
                  تعيين كلمة سر
                </button>
                <button
                  disabled={busy === row.id}
                  onClick={() => act(row, "active", { isActive: !row.isActive })}
                  className="rounded-lg bg-ink-100 px-3 py-1.5 text-[11px] font-bold text-ink-800 disabled:opacity-50"
                >
                  {row.isActive ? "إيقاف" : "تفعيل"}
                </button>
                {row.isLocked || row.failedLoginCount > 0 ? (
                  <button
                    disabled={busy === row.id}
                    onClick={() => act(row, "unlock")}
                    className="rounded-lg bg-ink-100 px-3 py-1.5 text-[11px] font-bold text-ink-800 disabled:opacity-50"
                  >
                    فك القفل
                  </button>
                ) : null}
              </div>
            ) : null}

            {resetFor?.id === row.id ? (
              <div className="mt-2 rounded-xl bg-ink-50 p-2">
                <p className="mb-1 text-[11px] font-semibold text-ink-700">
                  كلمة سر مؤقتة لـ {row.name}. لن تُعرض مرة أخرى، وسيُطلب منه تغييرها عند أول دخول.
                </p>
                <div className="flex gap-1.5">
                  <input
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="كلمة سر مؤقتة (8 أحرف على الأقل، حرف ورقم)"
                    className="h-10 flex-1 rounded-lg border border-ink-200 px-2 text-sm"
                    dir="ltr"
                  />
                  <button
                    disabled={busy === row.id || tempPassword.length < 8}
                    onClick={submitReset}
                    className="rounded-lg bg-ink-900 px-3 text-[11px] font-bold text-white disabled:opacity-40"
                  >
                    تعيين
                  </button>
                  <button
                    onClick={() => {
                      setResetFor(null);
                      setTempPassword("");
                    }}
                    className="rounded-lg bg-white px-3 text-[11px] font-bold text-ink-700 ring-1 ring-ink-200"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ))}
        {rows.length === 0 ? <p className="p-4 text-center text-sm text-ink-500">لا توجد حسابات مطابقة</p> : null}
      </div>
    </Shell>
  );
}
