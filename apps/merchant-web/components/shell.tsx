"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SESSION_EXPIRED_EVENT, apiFetch, clearSession, clearTokens, hasTokens, readSession, type Session } from "@/lib/api";

const TABS = [
  { href: "/", label: "الطلبات" },
  { href: "/products", label: "المنتجات" },
  { href: "/categories", label: "الأقسام" },
  { href: "/settings", label: "المتجر" },
  { href: "/settlements", label: "الحسابات" },
  { href: "/pricing", label: "معاينة السعر" },
  { href: "/documents", label: "أوراق المتجر" },
];

export function Shell({ children, title }: { children: ReactNode; title: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    setSession(readSession());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!session) return;
    // The header shows the shop, not the person: a cashier or a manager logging
    // in should still see the store they are working for.
    void apiFetch<{ nameAr: string }>("/merchant/me")
      .then((me) => setStoreName(me.nameAr))
      .catch(() => setStoreName(null));
  }, [session]);

  useEffect(() => {
    // No tokens means no session, even if the stored merchant name is still
    // there: the name is not what authenticates a request.
    if (ready && (!session || !hasTokens()) && !pathname.startsWith("/login")) router.replace("/login");
  }, [ready, session, pathname, router]);

  useEffect(() => {
    // A refresh that fails mid-visit ends the session; go back and sign in
    // instead of leaving the screen full of empty panels.
    const onExpired = () => {
      clearSession();
      setSession(null);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // The tab row wraps, so every tab is on screen and the active one is never
  // off the edge. No scrolling is involved.

  if (!ready) return <div className="p-6 text-sm text-ink-500">…</div>;
  if (!session) return null;

  return (
    <div className="min-h-screen bg-ink-100">
      <header className="bg-ink-900 px-4 pb-4 pt-5 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] text-white/80">لوحة التاجر</p>
            <h1 className="text-lg font-black">{storeName ?? session.name}</h1>
          </div>
          <button
            onClick={() => {
              clearTokens();
              clearSession();
              setSession(null);
              router.replace("/login");
            }}
            className="rounded-lg bg-white/15 px-3 py-1.5 text-[11px] font-semibold"
          >
            خروج
          </button>
        </div>
        <h2 className="mt-3 text-sm font-bold text-white/90">{title}</h2>
      </header>
      <nav ref={navRef} className="flex w-full flex-wrap items-center gap-1.5 bg-white px-3 py-2 shadow-card">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              data-active={active ? "true" : "false"}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold ${
                active ? "bg-brand-600 text-ink-900" : "bg-ink-100 text-ink-700"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <main className="px-3 py-4">{children}</main>
    </div>
  );
}
