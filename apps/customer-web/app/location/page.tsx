"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { saveLocation } from "@/lib/location";
import { BottomNav } from "@/components/bottom-nav";

interface UnitNode {
  id: string;
  level: string;
  nameAr: string;
  isOpen?: boolean;
  children: UnitNode[];
}

interface LocationRow {
  code: number;
  nameAr: string;
  isOpen: boolean;
  units: UnitNode[];
}

export default function LocationPage() {
  const router = useRouter();
  const [rows, setRows] = useState<LocationRow[]>([]);
  const [governorate, setGovernorate] = useState<number | null>(null);
  const [markazId, setMarkazId] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ locations: LocationRow[] }>("/geo/locations")
      .then((data) => {
        setRows(data.locations);
        if (data.locations.length === 1) setGovernorate(data.locations[0]!.code);
      })
      .catch(() => setError("تعذر تحميل المناطق"));
  }, []);

  const current = useMemo(() => rows.find((r) => r.code === governorate) ?? null, [rows, governorate]);
  const markaz = useMemo(() => current?.units.find((u) => u.id === markazId) ?? null, [current, markazId]);
  const chosen = useMemo(() => markaz?.children.find((c) => c.id === unitId) ?? null, [markaz, unitId]);

  function confirm() {
    if (!current) return;
    saveLocation({
      governorateCode: current.code,
      governorateName: current.nameAr,
      unitId: chosen?.id ?? markaz?.id ?? null,
      unitName: chosen?.nameAr ?? markaz?.nameAr ?? null,
      pathNames: [current.nameAr, markaz?.nameAr, chosen?.nameAr].filter(Boolean) as string[],
    });
    router.push("/");
  }

  return (
    <main className="px-4 pt-6">
      <h1 className="mb-1 text-xl font-extrabold">اختر منطقتك</h1>
      <p className="mb-4 text-sm text-ink-500">بنعرض لك المتاجر اللي توصلك في منطقتك بس</p>

      {error ? <p className="mb-3 rounded-xl bg-danger/10 p-3 text-xs text-danger">{error}</p> : null}

      {rows.length === 0 && !error ? (
        <p className="rounded-2xl border border-dashed border-ink-300 p-6 text-center text-sm text-ink-500">
          لا توجد مناطق متاحة حاليًا
        </p>
      ) : null}

      <h2 className="mb-2 text-sm font-bold">المحافظة</h2>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {rows.map((row) => (
          <button
            key={row.code}
            onClick={() => {
              setGovernorate(row.code);
              setMarkazId(null);
              setUnitId(null);
            }}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
              governorate === row.code ? "bg-brand-600 text-ink-900" : "bg-white text-ink-700 ring-1 ring-ink-100"
            }`}
          >
            {row.nameAr}
            {!row.isOpen ? " · مقفولة" : ""}
          </button>
        ))}
      </div>

      {current ? (
        <>
          <h2 className="mb-2 text-sm font-bold">المركز / القسم</h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {current.units.map((unit) => (
              <button
                key={unit.id}
                onClick={() => {
                  setMarkazId(unit.id);
                  setUnitId(null);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  markazId === unit.id ? "bg-brand-600 text-ink-900" : "bg-white text-ink-700 ring-1 ring-ink-100"
                }`}
              >
                {unit.nameAr}
                {unit.isOpen === false ? " · مقفول" : ""}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {markaz ? (
        <>
          <h2 className="mb-2 text-sm font-bold">الحي / المنطقة</h2>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {markaz.children.map((unit) => (
              <button
                key={unit.id}
                onClick={() => setUnitId(unit.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  unitId === unit.id ? "bg-brand-600 text-ink-900" : "bg-white text-ink-700 ring-1 ring-ink-100"
                }`}
              >
                {unit.nameAr}
                {unit.isOpen === false ? " · مقفول" : ""}
              </button>
            ))}
          </div>
        </>
      ) : null}

      <button
        onClick={confirm}
        disabled={!current || (!markaz && current.units.length > 0)}
        className="mt-2 h-12 w-full rounded-2xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300"
      >
        تأكيد المنطقة
      </button>
      <BottomNav />
    </main>
  );
}
