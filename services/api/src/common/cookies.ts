import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";

/**
 * Session cookies for the web apps.
 *
 * The mobile app keeps using the bearer header; nothing here is required for it.
 * A cookie-authenticated request is a cross-site risk by nature, so the guard
 * refuses state-changing requests that do not also carry the CSRF token.
 */
export const ACCESS_COOKIE = "gari_at";
export const REFRESH_COOKIE = "gari_rt";
export const CSRF_COOKIE = "gari_csrf";
export const CSRF_HEADER = "x-csrf-token";

const isProduction = () => process.env.NODE_ENV === "production";

function base(maxAgeMs: number, path = "/") {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Local development runs on http, where a Secure cookie would never be sent.
    secure: isProduction(),
    path,
    maxAge: maxAgeMs,
  };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

export function setSessionCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string; expiresIn: number },
): void {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, base(tokens.expiresIn * 1000));
  // The refresh cookie only travels to the refresh route.
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, base(30 * 24 * 3600 * 1000, "/api/v1/auth"));
  // Readable by the app on purpose: it has to echo it back in the header.
  res.cookie(CSRF_COOKIE, randomBytes(24).toString("base64url"), {
    ...base(30 * 24 * 3600 * 1000),
    httpOnly: false,
  });
}

export function clearSessionCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE, base(0));
  res.clearCookie(REFRESH_COOKIE, base(0, "/api/v1/auth"));
  res.clearCookie(CSRF_COOKIE, base(0));
}

/** True when this request was authenticated by cookie rather than by header. */
export function authenticatedByCookie(req: Request): boolean {
  const header = req.headers?.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) return false;
  return Boolean(parseCookies(req.headers?.cookie)[ACCESS_COOKIE]);
}

export function csrfSatisfied(req: Request): boolean {
  const cookies = parseCookies(req.headers?.cookie);
  const expected = cookies[CSRF_COOKIE];
  const provided = req.headers?.[CSRF_HEADER];
  if (!expected || typeof provided !== "string") return false;
  return provided.length === expected.length && provided === expected;
}
