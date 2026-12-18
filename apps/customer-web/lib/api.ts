import { arabicError } from "@gari-go/ui-web";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export interface Session {
  /** No longer used: the token is an httpOnly cookie the app cannot read. */
  accessToken?: string;
  /** No longer used: the refresh token is an httpOnly cookie too. */
  refreshToken?: string;
  user: { id: string; fullName: string; phone: string; role: string };
}

const KEY = "gari-go.customer.session";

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

export class ApiFailure extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** The CSRF token the API set, readable on purpose so it can be echoed back. */
export function readCsrf(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("gari_csrf="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : "";
}

export async function apiFetch<T>(
  path: string,
  // The session lives in an httpOnly cookie now; a token may still be passed for
  // callers that hold one (the mobile app), and it takes precedence.
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      "x-csrf-token": readCsrf(),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? `HTTP ${res.status}`);
    throw new ApiFailure(String(message), res.status);
  }
  return data as T;
}

export interface MerchantSummary {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  rating: number | null;
  ratingCount: number;
  logoUrl: string | null;
  deliveryFeeMinor: number;
}

export interface ProductRow {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionAr: string | null;
  priceMinor: number;
  imageUrl: string | null;
  inStock: boolean;
}

export interface Storefront {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  rating: number | null;
  categories: Array<{ id: string; nameAr: string; nameEn: string }>;
  products: ProductRow[];
}

export interface AddressRow {
  id: string;
  label: string;
  street: string;
  building: string | null;
  phone: string;
  isDefault: boolean;
  area: { nameAr: string; nameEn: string; level: string };
}

export interface OrderRow {
  id: string;
  code: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalMinor: number;
  itemsSubtotalMinor: number;
  deliveryFeeMinor: number;
  createdAt: string;
}

/** Payment state, in the customer's language. */
export const PAYMENT_AR: Record<string, string> = {
  PENDING: "بانتظار الدفع",
  AUTHORIZED: "مُعتمد من البنك",
  PAID: "مدفوع",
  FAILED: "فشل الدفع",
  CANCELLED: "ألغي الدفع",
  REFUNDED: "مسترجع",
  PARTIALLY_REFUNDED: "مسترجع جزئيًا",
};

export const STATUS_AR: Record<string, string> = {
  AWAITING_MERCHANT: "بانتظار المتجر",
  CONFIRMED: "تم القبول",
  PREPARING: "جاري التحضير",
  READY_FOR_PICKUP: "جاهز للاستلام",
  OUT_FOR_DELIVERY: "في الطريق إليك",
  DELIVERED: "تم التسليم",
  CANCELLED_BY_CUSTOMER: "ملغي",
  CANCELLED_BY_MERCHANT: "رفضه المتجر",
  CANCELLED_BY_PLATFORM: "ملغي",
  REFUNDED: "مسترجع",
};
