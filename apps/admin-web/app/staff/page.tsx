"use client";
import { useCallback, useEffect, useState } from "react";
import { Ltr } from "@gari-go/ui-web";
import { apiFetch } from "@/lib/api";
import { PERMISSION_LABEL_AR } from "@/lib/permissions";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  roleKey: string;
  roleNameAr: string;
  permissions: string[];
  isActive: boolean;
  lastLoginAt: string | null;
}

interface RoleRow {
  id: string;
  key: string;
  nameAr: string;
  permissions: string[];
}

export default function StaffPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", password: "", roleId: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiFetch<StaffRow[]>("/admin/staff")
      .then(setRows)
      .catch((e) => {
        if ((e as { status?: number }).status === 403) setForbidden(true);
        setRows([]);
      });
    void apiFetch<RoleRow[]>("/admin/roles").then((data) => {
      setRoles(data);
      setForm((current) => ({ ...current, roleId: current.roleId || (data[0]?.id ?? "") }));
    }).catch(() => setRoles([]));
  }, []);
  useEffect(load, [load]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/admin/staff", { method: "POST", body: form });
      setOpen(false);
      setForm({ fullName: "", email: "", password: "", roleId: roles[0]?.id ?? "" });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إنشاء الحساب");
    } finally {
      setBusy(false);
    }
  }

  async function setActive(id: string, isActive: boolean) {
    setBusy(true);
    try {
      await apiFetch(`/admin/staff/${id}`, { method: "PATCH", body: { isActive } });
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title={`الموظفون (${rows.length})`}>
      <button onClick={() => setOpen(true)} className="mb-3 h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900">
        + موظف جديد
      </button>

      <div className="space-y-2">
        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center text-xs text-ink-500">
            لا يوجد موظفون بعد
          </p>
        ) : (
          rows.map((staff) => (
            <div key={staff.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{staff.fullName}</p>
                  <p className="truncate text-[11px] text-ink-500">
                    <Ltr>{staff.email}</Ltr>
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${staff.isActive ? "bg-success/10 text-success" : "bg-ink-100 text-ink-500"}`}>
                  {staff.isActive ? "نشط" : "موقوف"}
                </span>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-accent-700">{staff.roleNameAr}</p>
              <p className="mt-0.5 text-[10px] text-ink-500">
                {staff.permissions.map((p) => PERMISSION_LABEL_AR[p] ?? p).join(" · ")}
              </p>
              <button
                disabled={busy}
                onClick={() => setActive(staff.id, !staff.isActive)}
                className={`mt-2 h-8 w-full rounded-lg text-[11px] font-bold ${staff.isActive ? "border border-danger/40 text-danger" : "bg-brand-600 text-ink-900"}`}
              >
                {staff.isActive ? "إيقاف الحساب وإنهاء جلساته" : "إعادة التفعيل"}
              </button>
            </div>
          ))
        )}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end bg-ink-900/40">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">موظف جديد</h3>
              <button onClick={() => setOpen(false)} className="text-ink-500">✕</button>
            </div>
            <div className="space-y-2.5">
              <input className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="الاسم" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              <input className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="name@garigo.com" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" placeholder="كلمة سر مؤقتة" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <select className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>{role.nameAr}</option>
                ))}
              </select>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <button disabled={busy} onClick={create} className="h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300">
                {busy ? "…" : "إنشاء الحساب"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Shell>
  );
}
