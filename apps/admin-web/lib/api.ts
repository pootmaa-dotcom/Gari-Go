import { arabicError } from "@gari-go/ui-web";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

const KEY = "gari-go.admin.session";

export interface Session {
  /** Kept only so old sessions in storage do not crash; the token lives in an
   * httpOnly cookie now and the app never sees it. */
  accessToken?: string;
  name: string;
  /** "*" for the owner account, otherwise the staff role's permissions */
  permissions?: string[];
  kind?: "owner" | "staff";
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

/** The CSRF token the API set, read from the readable cookie. */
export function readCsrf(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("gari_csrf="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : "";
}

export async function apiFetch<T>(path: string, options: { method?: string; body?: unknown; session?: Session | null } = {}): Promise<T> {
  const session = options.session ?? readSession();
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      // The session travels in an httpOnly cookie. The CSRF token is readable on
      // purpose: the browser sends the cookie by itself, so a state-changing
      // request has to prove it could read this value.
      "x-csrf-token": readCsrf(),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? `HTTP ${res.status}`);
    const error = new Error(arabicError(String(message), res.status)) as Error & { status?: number };
    // the status matters: "forbidden" must not look like "nothing here"
    error.status = res.status;
    throw error;
  }
  return data as T;
}

export const STATUS_AR: Record<string, string> = {
  AWAITING_MERCHANT: "بانتظار المتجر",
  CONFIRMED: "مقبول",
  PREPARING: "قيد التحضير",
  READY_FOR_PICKUP: "جاهز",
  OUT_FOR_DELIVERY: "في الطريق",
  DELIVERED: "تم التسليم",
  CANCELLED_BY_CUSTOMER: "ملغي",
  CANCELLED_BY_MERCHANT: "مرفوض",
  CANCELLED_BY_PLATFORM: "أوقفته الإدارة",
  REFUNDED: "مسترجع",
};

/** Payment state in the customer's language, shared by the three apps. */
export const PAYMENT_AR: Record<string, string> = {
  PENDING: "بانتظار الدفع",
  AUTHORIZED: "مُعتمد من البنك",
  PAID: "مدفوع",
  FAILED: "فشل الدفع",
  CANCELLED: "ألغي الدفع",
  REFUNDED: "مسترجع",
  PARTIALLY_REFUNDED: "مسترجع جزئيًا",
};

export interface Overview {
  activeMerchants: number;
  orders: number;
  /** false for accounts without FINANCE_VIEW: the money fields are absent, not zero */
  moneyVisible: boolean;
  deliveredGmvMinor?: number;
  commissionMinor?: number;
}

export interface MerchantRow {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  status: string;
  governorate: string;
  createdAt: string;
}

export interface AdminOrder {
  id: string;
  code: string;
  status: string;
  merchant: string;
  totalMinor: number;
  /** null unless the account holds FINANCE_VIEW */
  commissionMinor: number | null;
  itemCount: number;
  placedAt: string;
  paymentMethod: string;
  /** the same payment state the customer and the merchant see */
  paymentStatus: string;
  /** the driver carrying it, or null while it waits for one */
  driver: { id: string; fullName: string; phone: string; deliveryStatus: string } | null;
}

export interface CommissionRuleRow {
  id: string;
  scope: string;
  merchant: string | null;
  rateBps: number;
  fixedFeeMinor: number;
  basis: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface SettlementRow {
  id: string;
  code: string;
  merchant: string;
  status: string;
  netMinor: number;
  orderCount: number;
  periodStart: string;
  periodEnd: string;
  payoutReference?: string | null;
}

export interface ZoneRow {
  id: string;
  nameAr: string;
  merchant: string;
  governorate: string;
  area: string;
  level: string;
  feeRules: Array<{ minOrderMinor: number; maxOrderMinor: number | null; feeMinor: number; etaMinMinutes: number }>;
}

export interface UserRow {
  id: string;
  fullName: string;
  phone: string;
  role: string;
  isActive: boolean;
  merchant: string | null;
  merchantRole: string | null;
  createdAt: string;
}
