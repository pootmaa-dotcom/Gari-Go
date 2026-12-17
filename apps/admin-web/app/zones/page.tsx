"use client";
import { useEffect, useState } from "react";
import { Price } from "@gari-go/ui-web";
import { apiFetch, type ZoneRow } from "@/lib/api";
import { Shell } from "@/components/shell";

interface Governorate {
  code: number;
  nameAr: string;
  nameEn: string;
  region: string;
}

export default function ZonesPage() {
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);

  useEffect(() => {
    void apiFetch<ZoneRow[]>("/admin/zones").then(setZones).catch(() => setZones([]));
    void apiFetch<{ governorates: Governorate[] }>("/admin/geo")
      .then((data) => setGovernorates(data.governorates as Governorate[]))
      .catch(() => setGovernorates([]));
  }, []);

  return (
    <Shell title="المحافظات ومناطق التوصيل">
      <h3 className="mb-2 text-sm font-bold">المحافظات ({governorates.length})</h3>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {governorates.map((g) => (
          <span key={g.code} className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-700 shadow-card">
            {g.nameAr}
          </span>
        ))}
      </div>

      <h3 className="mb-2 text-sm font-bold">مناطق التوصيل ({zones.length})</h3>
      <div className="space-y-2">
        {zones.map((zone) => (
          <div key={zone.id} className="rounded-2xl bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{zone.merchant}</p>
              <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold text-ink-700">{zone.level}</span>
            </div>
            <p className="text-[11px] text-ink-500">
              {zone.governorate} · {zone.area}
            </p>
            <div className="mt-1.5 space-y-0.5">
              {zone.feeRules.map((rule, index) => (
                <p key={index} className="text-[11px] text-ink-500">
                  من <Price minor={rule.minOrderMinor} locale="ar" />
                  {rule.maxOrderMinor ? <> إلى <Price minor={rule.maxOrderMinor} locale="ar" /></> : " وأكثر"} — التوصيل{" "}
                  <Price minor={rule.feeMinor} locale="ar" /> · {rule.etaMinMinutes} د
                </p>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
