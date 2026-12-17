"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useLocation } from "@/lib/location";

interface UnitNode {
  id: string;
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

/**
 * The saved area can be hidden or closed by the owner at any time. When that
 * happens the customer gets a plain Arabic sentence and a way to pick again,
 * instead of an empty storefront they cannot explain.
 */
export function LocationBanner() {
  const location = useLocation();
  const [rows, setRows] = useState<LocationRow[] | null>(null);

  useEffect(() => {
    void apiFetch<{ locations: LocationRow[] }>("/geo/locations")
      .then((data) => setRows(data.locations))
      .catch(() => setRows([]));
  }, []);

  if (!location) {
    return (
      <div className="-mt-4 rounded-t-3xl bg-white px-5 pt-5">
        <Link href="/location" className="flex items-center justify-between rounded-2xl bg-brand-50 px-3 py-2.5 text-xs font-bold text-brand-700">
          <span>اختر منطقتك لعرض المتاجر القريبة</span>
          <span>›</span>
        </Link>
      </div>
    );
  }

  const governorate = rows?.find((r) => r.code === location.governorateCode);
  const findUnit = (nodes: UnitNode[]): UnitNode | null => {
    for (const node of nodes) {
      if (node.id === location.unitId) return node;
      const child = findUnit(node.children);
      if (child) return child;
    }
    return null;
  };
  const unit = governorate ? findUnit(governorate.units) : null;
  const closed = rows !== null && (!governorate || !governorate.isOpen || (location.unitId !== null && !unit));

  return (
    <div className="-mt-4 rounded-t-3xl bg-white px-5 pt-5">
      {closed ? (
        <Link href="/location" className="block rounded-2xl bg-danger/10 px-3 py-2.5 text-xs font-bold text-danger">
          منطقتك ({location.pathNames.join(" · ")}) غير متاحة للطلب حاليًا. اضغط لاختيار منطقة أخرى.
        </Link>
      ) : (
        <Link href="/location" className="flex items-center justify-between rounded-2xl bg-sand-50 px-3 py-2.5 text-xs font-bold text-ink-700">
          <span>توصيل إلى: {location.pathNames.join(" · ")}</span>
          <span className="text-brand-600">تغيير</span>
        </Link>
      )}
    </div>
  );
}
