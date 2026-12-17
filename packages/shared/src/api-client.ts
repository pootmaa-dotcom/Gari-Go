/**
 * Typed client for the Gari Go API. Shared by the three websites and the four
 * mobile apps so request shapes cannot drift from the backend.
 */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody | null;
  constructor(status: number, body: ApiErrorBody | null, message?: string) {
    super(message ?? body?.message?.toString() ?? `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  /** called when a 401 comes back so the app can refresh or sign out */
  onUnauthorized?: () => void;
  getToken?: () => string | null | Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly opts: ApiClientOptions;

  constructor(opts: ApiClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.opts = opts;
  }

  private buildUrl(path: string, query?: RequestOptions["query"]): string {
    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    if (!query) return url;
    const params = Object.entries(query)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    return params.length ? `${url}?${params.join("&")}` : url;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    const token = await this.opts.getToken?.();
    const headers: Record<string, string> = {
      accept: "application/json",
      ...options.headers,
    };
    if (options.body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;

    const res = await doFetch(this.buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });

    if (res.status === 401) this.opts.onUnauthorized?.();

    const text = await res.text();
    const parsed: unknown = text ? safeJson(text) : null;
    if (!res.ok) {
      throw new ApiError(res.status, (parsed as ApiErrorBody | null) ?? null);
    }
    return parsed as T;
  }

  get<T>(path: string, query?: RequestOptions["query"]) {
    return this.request<T>(path, { query });
  }
  post<T>(path: string, body?: unknown) {
    return this.request<T>(path, { method: "POST", body });
  }
  patch<T>(path: string, body?: unknown) {
    return this.request<T>(path, { method: "PATCH", body });
  }
  delete<T>(path: string) {
    return this.request<T>(path, { method: "DELETE" });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Response shapes the clients use. Kept narrow on purpose: the API returns the
// same field names, so a change here is a compile error in every app.
// ---------------------------------------------------------------------------
export interface GovernorateDto {
  code: number;
  isoCode: string;
  nameEn: string;
  nameAr: string;
  region: string;
}

export interface AdminUnitDto {
  id: string;
  level: string;
  nameEn: string;
  nameAr: string;
  parentId: string | null;
  children?: AdminUnitDto[];
}

export interface ProductDto {
  id: string;
  nameEn: string;
  nameAr: string;
  priceMinor: number;
  currency: string;
  imageUrl: string | null;
  inStock: boolean;
}

export interface MerchantPublicDto {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  status: string;
  rating: number | null;
  deliveryFeeMinor: number;
  minOrderMinor: number;
}

export interface OrderDto {
  id: string;
  code: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  itemsSubtotalMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  commissionMinor: number;
  merchantNetMinor: number;
  createdAt: string;
}

export interface BalanceDto {
  merchantId: string;
  currency: string;
  availableMinor: number;
  pendingMinor: number;
  lifetimeGrossMinor: number;
  lifetimeCommissionMinor: number;
}
