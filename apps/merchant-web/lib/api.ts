import { arabicError } from "@gari-go/ui-web";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export interface Session {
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

/**
 * Tokens for this console.
 *
 * The mobile app sends a bearer token, and this console now does the same: it is
 * served from a different site than the API, where the API's SameSite=Lax
 * session cookie is never sent, so cookie sign-in cannot work here at all.
 *
 * The access token stays in memory only. The refresh token is kept in
 * sessionStorage as well, so a page reload can re-establish the session without
 * a fresh password; sessionStorage dies with the tab. The cost of the whole
 * arrangement, stated plainly: a script that runs on this page can read both,
 * which the httpOnly cookie design prevented. Nothing else is stored.
 */
let accessToken: string | null = null;
let refreshToken: string | null = null;
const REFRESH_KEY = "gari-go.merchant.rt";
/** Fired when a refresh fails, so the shell can send the user to sign in. */
export const SESSION_EXPIRED_EVENT = "gari-go:session-expired";

export function setTokens(tokens: { accessToken?: string; refreshToken?: string }): void {
  if (tokens.accessToken) accessToken = tokens.accessToken;
  if (tokens.refreshToken) {
    refreshToken = tokens.refreshToken;
    try {
      window.sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    } catch {
      // A browser that refuses sessionStorage still works until the tab reloads.
    }
  }
}

export function clearTokens(): void {
  accessToken = null;
  refreshToken = null;
  try {
    window.sessionStorage.removeItem(REFRESH_KEY);
  } catch {
    /* nothing to clear */
  }
}

function storedRefreshToken(): string | null {
  if (refreshToken) return refreshToken;
  try {
    refreshToken = window.sessionStorage.getItem(REFRESH_KEY);
  } catch {
    refreshToken = null;
  }
  return refreshToken;
}

/** True when this tab can still talk to the API, with or without a refresh. */
export function hasTokens(): boolean {
  return Boolean(accessToken || storedRefreshToken());
}

export function authHeader(): Record<string, string> {
  return accessToken ? { authorization: `Bearer ${accessToken}` } : {};
}

let inFlightRefresh: Promise<boolean> | null = null;

/**
 * One refresh at a time.
 *
 * A page load fires several requests at once and they all 401 together. Each
 * one would call /auth/refresh with the same token; the first rotates it and
 * the rest are rejected as revoked, which used to end the session for no
 * reason. Every caller now shares a single in-flight refresh.
 */
function refreshSession(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = doRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

async function doRefresh(): Promise<boolean> {
  const token = storedRefreshToken();
  if (!token) return false;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ refreshToken: token }),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { accessToken?: string; refreshToken?: string };
    if (!body.accessToken || !body.refreshToken) return false;
    setTokens(body);
    return true;
  } catch {
    return false;
  }
}

function expireSession(): void {
  clearTokens();
  clearSession();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; session?: Session | null } = {},
): Promise<T> {
  const session = options.session ?? readSession();
  const send = () =>
    fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...authHeader(),
        ...(session ? { "x-merchant-id": session.merchantId } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

  let res = await send();
  // An access token lives 15 minutes. One refresh and one retry, then the
  // session is over: no loop, so a revoked account cannot spin here.
  if (res.status === 401 && (await refreshSession())) {
    res = await send();
  }
  if (res.status === 401) {
    expireSession();
    throw new Error("انتهت الجلسة، سجّل الدخول من جديد");
  }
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
