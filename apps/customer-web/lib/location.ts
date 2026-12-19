"use client";
import { useEffect, useState } from "react";

export interface SelectedLocation {
  governorateCode: number;
  governorateName: string;
  unitId: string | null;
  unitName: string | null;
  pathNames: string[];
}

const KEY = "gari-go.location";
const EVENT = "gari-go:location";

export function readLocation(): SelectedLocation | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SelectedLocation;
  } catch {
    return null;
  }
}

export function saveLocation(location: SelectedLocation | null): void {
  if (!location) window.localStorage.removeItem(KEY);
  else window.localStorage.setItem(KEY, JSON.stringify(location));
  window.dispatchEvent(new Event(EVENT));
}

export function useLocation(): SelectedLocation | null {
  const [location, setLocation] = useState<SelectedLocation | null>(null);
  useEffect(() => {
    setLocation(readLocation());
    const onChange = () => setLocation(readLocation());
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);
  return location;
}
