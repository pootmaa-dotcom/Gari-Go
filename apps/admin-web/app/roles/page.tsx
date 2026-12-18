"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ALL_PERMISSIONS, PERMISSION_LABEL_AR } from "@/lib/permissions";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

interface RoleRow {
  id: string;
  key: string;
  nameAr: string;
  permissions: string[];
  isSystem: boolean;
  staffCount: number;
}

export default function RolesPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<RoleRow[]>([]);
  const [selected, setSelected] = useState<RoleRow | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [newRole, setNewRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<RoleRow[]>("/admin/roles")
      .then(setRows)
      .catch((e) => {
        if ((e as { status?: number }).status === 403) setForbidden(true);
        setRows([]);
      });
  }, []);
  useEffect(load, [load]);

  function toggle(permission: string) {
    setPermissions((current) =>
      current.includes(permission) ? current.filter((p) => p !== permission) : [...current, permission],
    );
  }

  async function save() {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/admin/roles/${selected.id}`, { method: "PATCH", body: { permissions } });
      setMessage("تم الحفظ، والصلاحيات الجديدة سارية على الموظفين فورًا");
      load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!newRole.trim()) return;
    setBusy(true);
    try {
      await apiFetch("/admin/roles", { method: "POST", body: { nameAr: newRole, permissions: [] } });
      setNewRole("");
      load();
    } finally {
      setBusy(false);
    }
  }

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="الأدوار والصلاحيات">
      <div className="space-y-2">
        {rows.map((role) => (
          <button
            key={role.id}
            onClick={() => {
              setSelected(role);
              setPermissions(role.permissions);
              setMessage(null);
            }}
            className={`w-full rounded-2xl bg-white p-3 text-right shadow-card ${selected?.id === role.id ? "ring-2 ring-brand-500" : ""}`}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{role.nameAr}</p>
              <span className="text-[10px] text-ink-500">{role.staffCount} موظف</span>
            </div>
            <p className="mt-0.5 text-[10px] text-ink-500">
              {role.permissions.length === 0
                ? "بدون صلاحيات"
                : role.permissions.map((p) => PERMISSION_LABEL_AR[p] ?? p).join(" · ")}
            </p>
          </button>
        ))}
      </div>

      {selected ? (
        <div className="mt-3 rounded-2xl bg-white p-3 shadow-card">
          <p className="mb-2 text-sm font-bold">صلاحيات: {selected.nameAr}</p>
          <div className="space-y-1.5">
            {ALL_PERMISSIONS.map((permission) => (
              <label key={permission} className="flex items-center justify-between rounded-xl bg-ink-100/60 px-3 py-2 text-xs">
                <span className="font-semibold text-ink-700">{PERMISSION_LABEL_AR[permission]}</span>
                <input
                  type="checkbox"
                  checked={permissions.includes(permission)}
                  onChange={() => toggle(permission)}
                  className="h-4 w-4 accent-brand-600"
                />
              </label>
            ))}
          </div>
          {message ? <p className="mt-2 text-[11px] text-ink-500">{message}</p> : null}
          <button disabled={busy} onClick={save} className="mt-2 h-10 w-full rounded-xl bg-brand-600 text-xs font-bold text-ink-900 disabled:bg-ink-300">
            {busy ? "…" : "حفظ الصلاحيات"}
          </button>
        </div>
      ) : null}

      <div className="mt-3 rounded-2xl bg-white p-3 shadow-card">
        <p className="mb-2 text-xs font-bold">دور جديد</p>
        <div className="flex gap-2">
          <input className="h-9 flex-1 rounded-lg border border-ink-300 px-2 text-sm" placeholder="اسم الدور" value={newRole} onChange={(e) => setNewRole(e.target.value)} />
          <button disabled={busy} onClick={create} className="h-9 rounded-lg bg-ink-900 px-3 text-xs font-bold text-white disabled:bg-ink-300">
            إضافة
          </button>
        </div>
      </div>
    </Shell>
  );
}
