import { arabicError } from "@gari-go/ui-web";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export interface Session {
  /** No longer used: the token is an httpOnly cookie the app cannot read. */
  accessToken?: string;
  /** No longer used: the refresh token is an httpOnly cookie too. */
  refreshToken?: string;
  merchantId: string;
  name: string;
}

const KEY = "gari-go.merchant.session";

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

/** The CSRF token the API set, readable on purpose so it can be echoed back. */
export function readCsrf(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("gari_csrf="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : "";
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; session?: Session | null } = {},
): Promise<T> {
  const session = options.session ?? readSession();
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(session ? { "x-merchant-id": session.merchantId } : {}),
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
  AWAITING_MERCHANT: "طلب جديد",
  CONFIRMED: "مقبول",
  PREPARING: "قيد التحضير",
  READY_FOR_PICKUP: "جاهز للمندوب",
  OUT_FOR_DELIVERY: "في الطريق",
  DELIVERED: "تم التسليم",
  CANCELLED_BY_CUSTOMER: "ألغاه الزبون",
  CANCELLED_BY_MERCHANT: "مرفوض",
  CANCELLED_BY_PLATFORM: "ملغي",
  REFUNDED: "مسترجع",
};

export interface MerchantOrder {
  id: string;
  code: string;
  status: string;
  totalMinor: number;
  merchantNetMinor: number;
  commissionMinor: number;
  paymentMethod: string;
  /** the same payment state the customer and the admin see */
  paymentStatus: string;
  createdAt: string;
  itemCount: number;
}

export interface ProductRow {
  id: string;
  sku: string | null;
  nameEn: string;
  nameAr: string;
  priceMinor: number;
  status: string;
  isActive: boolean;
  stockQty: number;
  trackStock: boolean;
  categoryNameAr: string | null;
}

export interface CategoryRow {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  productCount: number;
}

export interface Settings {
  branchId: string | null;
  isOpen: boolean;
  prepTimeMinutes: number;
  zoneId: string | null;
  deliveryFeeMinor: number;
  minOrderMinor: number;
  etaMinMinutes: number;
  etaMaxMinutes: number;
}

export interface Balance {
  availableMinor: number;
  pendingMinor: number;
  lifetimeGrossMinor: number;
  lifetimeCommissionMinor: number;
  lifetimeSettledMinor: number;
}

export interface SettlementRow {
  id: string;
  code: string;
  status: string;
  netMinor: number;
  orderCount: number;
  periodStart: string;
  periodEnd: string;
}
