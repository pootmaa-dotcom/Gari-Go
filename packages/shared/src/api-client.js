"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiClient = exports.ApiError = void 0;
class ApiError extends Error {
    status;
    body;
    constructor(status, body, message) {
        super(message ?? body?.message?.toString() ?? `HTTP ${status}`);
        this.name = "ApiError";
        this.status = status;
        this.body = body;
    }
}
exports.ApiError = ApiError;
class ApiClient {
    baseUrl;
    opts;
    constructor(opts) {
        this.baseUrl = opts.baseUrl.replace(/\/$/, "");
        this.opts = opts;
    }
    buildUrl(path, query) {
        const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
        if (!query)
            return url;
        const params = Object.entries(query)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
        return params.length ? `${url}?${params.join("&")}` : url;
    }
    async request(path, options = {}) {
        const doFetch = this.opts.fetchImpl ?? fetch;
        const token = await this.opts.getToken?.();
        const headers = {
            accept: "application/json",
            ...options.headers,
        };
        if (options.body !== undefined)
            headers["content-type"] = "application/json";
        if (token)
            headers.authorization = `Bearer ${token}`;
        const res = await doFetch(this.buildUrl(path, options.query), {
            method: options.method ?? "GET",
            headers,
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            signal: options.signal,
        });
        if (res.status === 401)
            this.opts.onUnauthorized?.();
        const text = await res.text();
        const parsed = text ? safeJson(text) : null;
        if (!res.ok) {
            throw new ApiError(res.status, parsed ?? null);
        }
        return parsed;
    }
    get(path, query) {
        return this.request(path, { query });
    }
    post(path, body) {
        return this.request(path, { method: "POST", body });
    }
    patch(path, body) {
        return this.request(path, { method: "PATCH", body });
    }
    delete(path) {
        return this.request(path, { method: "DELETE" });
    }
}
exports.ApiClient = ApiClient;
function safeJson(text) {
    try {
        return JSON.parse(text);
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=api-client.js.map