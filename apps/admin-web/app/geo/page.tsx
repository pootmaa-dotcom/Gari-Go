"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { LEVEL_AR, type AdminGovernorateRow, type AdminUnitRow } from "@/lib/geo";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

export default function GeoPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<AdminGovernorateRow[]>([]);
  const [openCode, setOpenCode] = useState<number | null>(19);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState<string | "root">("root");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const load = useCallback(() => {
    void apiFetch<{ governorates: AdminGovernorateRow[] }>("/admin/geo")
      .then((data) => setRows(data.governorates))
      .catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);

  const current = useMemo(() => rows.find((r) => r.code === openCode) ?? null, [rows, openCode]);

  async function toggleGovernorate(code: number, patch: { isVisible?: boolean; isOpen?: boolean }) {
    setBusy(true);
    try {
      await apiFetch(`/admin/geo/governorates/${code}`, { method: "PATCH", body: patch });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleUnit(unit: AdminUnitRow, patch: { isVisible?: boolean; isOpen?: boolean; archived?: boolean }) {
    setBusy(true);
    try {
      await apiFetch(`/admin/geo/units/${unit.id}`, { method: "PATCH", body: patch });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function rename(unit: AdminUnitRow) {
    if (!editName.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/geo/units/${unit.id}`, { method: "PATCH", body: { nameAr: editName } });
      setEditing(null);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function move(unit: AdminUnitRow, direction: -1 | 1) {
    setBusy(true);
    try {
      await apiFetch(`/admin/geo/units/${unit.id}`, {
        method: "PATCH",
        body: { sortOrder: Math.max(0, unit.sortOrder + direction) },
      });
      load();
    } finally {
      setBusy(false);
    }
  }

  async function addUnit() {
    if (!current || !newName.trim()) return;
    setBusy(true);
    try {
      await apiFetch("/admin/geo/units", {
        method: "POST",
        body: {
          governorateCode: current.code,
          parentId: newParent === "root" ? null : newParent,
          level: newParent === "root" ? "MARKAZ" : "NEIGHBORHOOD",
          nameAr: newName,
          nameEn: newName,
          isVisible: true,
          isOpen: true,
        },
      });
      setNewName("");
      load();
    } finally {
      setBusy(false);
    }
  }

  const markazList = () => current?.units.filter((u) => u.level !== "NEIGHBORHOOD") ?? [];
  const childrenOf = (parentId: string) => current?.units.filter((u) => u.parentId === parentId) ?? [];

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="المحافظات والمناطق">
      <h3 className="mb-2 text-sm font-bold">المحافظات ({rows.length})</h3>
      <div className="mb-4 grid grid-cols-2 gap-1.5">
        {rows.map((g) => (
          <button
            key={g.code}
            onClick={() => setOpenCode(g.code)}
            className={`rounded-xl px-2.5 py-2 text-[11px] font-bold shadow-card ${
              openCode === g.code ? "bg-brand-600 text-ink-900" : g.isVisible ? "bg-white text-ink-900" : "bg-ink-100 text-ink-500"
            }`}
          >
            {g.nameAr}
            {!g.isVisible ? " · مخفية" : ""}
          </button>
        ))}
      </div>

      {current ? (
        <>
          <div className="mb-3 rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{current.nameAr}</p>
              <span className="text-[11px] text-ink-500">كود {current.code}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <button
                disabled={busy}
                onClick={() => toggleGovernorate(current.code, { isVisible: !current.isVisible })}
                className={`h-9 flex-1 rounded-xl text-[11px] font-bold ${current.isVisible ? "bg-success/10 text-success" : "bg-ink-100 text-ink-700"}`}
              >
                {current.isVisible ? "ظاهرة للعملاء" : "مخفية"}
              </button>
              <button
                disabled={busy}
                onClick={() => toggleGovernorate(current.code, { isOpen: !current.isOpen })}
                className={`h-9 flex-1 rounded-xl text-[11px] font-bold ${current.isOpen ? "bg-accent-50 text-accent-700" : "bg-danger/10 text-danger"}`}
              >
                {current.isOpen ? "مفتوحة للطلب" : "مقفولة"}
              </button>
            </div>
          </div>

          <h3 className="mb-2 text-sm font-bold">المراكز والأحياء</h3>
          <div className="space-y-2">
            {(markazList()).map((markaz) => (
              <div key={markaz.id} className="rounded-2xl bg-white p-3 shadow-card">
                <div className="flex items-center justify-between gap-2">
                  {editing === markaz.id ? (
                    <input
                      className="h-8 flex-1 rounded-lg border border-ink-300 px-2 text-sm"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onBlur={() => rename(markaz)}
                    />
                  ) : (
                    <button onClick={() => { setEditing(markaz.id); setEditName(markaz.nameAr); }} className="text-sm font-bold">
                      {markaz.nameAr}
                    </button>
                  )}
                  <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold">{LEVEL_AR[markaz.level] ?? markaz.level}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button disabled={busy} onClick={() => toggleUnit(markaz, { isVisible: !markaz.isVisible })} className={`h-7 rounded-lg px-2 text-[10px] font-bold ${markaz.isVisible ? "bg-success/10 text-success" : "bg-ink-100 text-ink-500"}`}>
                    {markaz.isVisible ? "ظاهر" : "مخفي"}
                  </button>
                  <button disabled={busy} onClick={() => toggleUnit(markaz, { isOpen: !markaz.isOpen })} className={`h-7 rounded-lg px-2 text-[10px] font-bold ${markaz.isOpen ? "bg-accent-50 text-accent-700" : "bg-danger/10 text-danger"}`}>
                    {markaz.isOpen ? "مفتوح" : "مقفول"}
                  </button>
                  <button disabled={busy} onClick={() => move(markaz, -1)} className="h-7 rounded-lg bg-ink-100 px-2 text-[10px] font-bold">↑</button>
                  <button disabled={busy} onClick={() => move(markaz, 1)} className="h-7 rounded-lg bg-ink-100 px-2 text-[10px] font-bold">↓</button>
                  <button disabled={busy} onClick={() => toggleUnit(markaz, { archived: !markaz.archived })} className="h-7 rounded-lg bg-ink-100 px-2 text-[10px] font-bold text-ink-500">
                    {markaz.archived ? "استرجاع" : "أرشفة"}
                  </button>
                </div>

                <ul className="mt-2 space-y-1 border-t border-ink-100 pt-2">
                  {childrenOf(markaz.id).map((unit) => (
                    <li key={unit.id} className="flex items-center justify-between gap-2">
                      {editing === unit.id ? (
                        <input
                          className="h-7 flex-1 rounded-lg border border-ink-300 px-2 text-xs"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onBlur={() => rename(unit)}
                        />
                      ) : (
                        <button onClick={() => { setEditing(unit.id); setEditName(unit.nameAr); }} className="text-xs font-semibold text-ink-700">
                          {unit.nameAr}
                        </button>
                      )}
                      <span className="flex gap-1">
                        <button disabled={busy} onClick={() => toggleUnit(unit, { isVisible: !unit.isVisible })} className={`rounded px-1.5 text-[10px] font-bold ${unit.isVisible ? "text-success" : "text-ink-500"}`}>
                          {unit.isVisible ? "ظاهر" : "مخفي"}
                        </button>
                        <button disabled={busy} onClick={() => toggleUnit(unit, { isOpen: !unit.isOpen })} className={`rounded px-1.5 text-[10px] font-bold ${unit.isOpen ? "text-accent-700" : "text-danger"}`}>
                          {unit.isOpen ? "مفتوح" : "مقفول"}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-2xl bg-white p-3 shadow-card">
            <p className="mb-2 text-xs font-bold">إضافة مركز أو حي</p>
            <select
              className="mb-2 h-9 w-full rounded-lg border border-ink-300 px-2 text-xs"
              value={newParent}
              onChange={(e) => setNewParent(e.target.value)}
            >
              <option value="root">مركز جديد داخل {current.nameAr}</option>
              {(markazList()).map((m) => (
                <option key={m.id} value={m.id}>حي داخل {m.nameAr}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                className="h-9 flex-1 rounded-lg border border-ink-300 px-2 text-sm"
                placeholder="الاسم بالعربي"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button disabled={busy} onClick={addUnit} className="h-9 rounded-lg bg-brand-600 px-3 text-xs font-bold text-ink-900 disabled:bg-ink-300">
                إضافة
              </button>
            </div>
          </div>
        </>
      ) : null}
    </Shell>
  );
}
