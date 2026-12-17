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
export declare class ApiError extends Error {
    readonly status: number;
    readonly body: ApiErrorBody | null;
    constructor(status: number, body: ApiErrorBody | null, message?: string);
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
export declare class ApiClient {
    private readonly baseUrl;
    private readonly opts;
    constructor(opts: ApiClientOptions);
    private buildUrl;
    request<T>(path: string, options?: RequestOptions): Promise<T>;
    get<T>(path: string, query?: RequestOptions["query"]): Promise<T>;
    post<T>(path: string, body?: unknown): Promise<T>;
    patch<T>(path: string, body?: unknown): Promise<T>;
    delete<T>(path: string): Promise<T>;
}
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
//# sourceMappingURL=api-client.d.ts.map