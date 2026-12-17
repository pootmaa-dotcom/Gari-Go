"use client";

const KEY = "gari-go.merchant.session";

export interface Session {
  accessToken: string;
  refreshToken: string;
  merchantId: string;
  name: string;
}

export function saveSession(session: Session): void {
  window.localStorage.setItem(KEY, JSON.stringify(session));
}

export function readSession(): Session | null {
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  window.localStorage.removeItem(KEY);
}
