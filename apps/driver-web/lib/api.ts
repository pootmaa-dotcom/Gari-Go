import { arabicError } from "@gari-go/ui-web";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

const KEY = "gari-go.driver.session";

export interface Session {
  name: string;
  phone: string;
}

export function readSession(): Session | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  window.localStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  window.localStorage.removeItem(KEY);
}

/** The CSRF token the API set, readable on purpose; the session cookie is not. */
export function readCsrf(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("gari_csrf="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : "";
}

export async function apiFetch<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      "x-csrf-token": readCsrf(),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? `HTTP ${res.status}`);
    throw new Error(arabicError(String(message), res.status));
  }
  return data as T;
}

export interface Delivery {
  orderId: string;
  code: string;
  status: "ASSIGNED" | "PICKED_UP";
  amountToCollectMinor: number;
  paymentMethod: string;
  note: string | null;
  address: string;
  customerPhone: string;
}

export interface DeliveriesResponse {
  driver: { id: string; isActive: boolean };
  outstandingMinor: number;
  deliveries: Delivery[];
}
