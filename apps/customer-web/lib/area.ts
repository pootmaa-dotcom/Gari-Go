"use client";
import { useEffect, useState } from "react";
import { apiFetch } from "./api";
import { useLocation, type SelectedLocation } from "./location";

export interface UnitNode {
  id: string;
  nameAr: string;
  isOpen?: boolean;
  children: UnitNode[];
}

export interface LocationRow {
  code: number;
  nameAr: string;
  isOpen: boolean;
  units: UnitNode[];
}

export interface AreaStatus {
  location: SelectedLocation | null;
  /** true when the saved area is hidden or closed: nothing is orderable there */
  closed: boolean;
  reason: string | null;
  governorateOpen: boolean;
  unitId: string | null;
}

function findUnit(nodes: UnitNode[], id: string | null): UnitNode | null {
  if (!id) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findUnit(node.children, id);
    if (child) return child;
  }
  return null;
}

/**
 * One source of truth for "can this customer order here". The banner, the
 * merchant list and the store page all read it, so the buttons cannot say yes
 * while the API says no.
 */
export function useAreaStatus(): AreaStatus {
  const location = useLocation();
  const [rows, setRows] = useState<LocationRow[] | null>(null);

  useEffect(() => {
    void apiFetch<{ locations: LocationRow[] }>("/geo/locations")
      .then((data) => setRows(data.locations))
      .catch(() => setRows([]));
  }, []);

  if (!location) {
    return { location: null, closed: false, reason: null, governorateOpen: true, unitId: null };
  }

  const governorate = rows?.find((r) => r.code === location.governorateCode) ?? null;
  if (rows === null) {
    // Still loading: do not claim the area is closed.
    return { location, closed: false, reason: null, governorateOpen: true, unitId: location.unitId };
  }
  if (!governorate) {
    return {
      location,
      closed: true,
      reason: "منطقتك غير متاحة للطلب حاليًا",
      governorateOpen: false,
      unitId: location.unitId,
    };
  }
  if (!governorate.isOpen) {
    return { location, closed: true, reason: "الطلب مقفول مؤقتًا في محافظتك", governorateOpen: false, unitId: location.unitId };
  }
  const unit = findUnit(governorate.units, location.unitId);
  if (location.unitId && !unit) {
    return { location, closed: true, reason: "الحي الذي اخترته لم يعد متاحًا", governorateOpen: true, unitId: location.unitId };
  }
  if (unit && unit.isOpen === false) {
    return { location, closed: true, reason: "الطلب مقفول مؤقتًا في منطقتك", governorateOpen: true, unitId: location.unitId };
  }
  return { location, closed: false, reason: null, governorateOpen: true, unitId: location.unitId };
}
