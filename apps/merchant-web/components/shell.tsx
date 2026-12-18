"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch, clearSession, readSession, type Session } from "@/lib/api";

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
    if (ready && !session && pathname !== "/login") router.replace("/login");
  }, [ready, session, pathname, router]);

  // The tab row scrolls. Keep the current tab visible in it, so the active
  // page is never off the edge of the row.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname, ready]);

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
      <nav ref={navRef} className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto overflow-y-hidden bg-white px-3 py-2 shadow-card">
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
