"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clearSession, readSession, type Session } from "@/lib/api";
import { can } from "@/lib/permissions";

const TABS = [
  { href: "/", label: "الرئيسية", permission: "ORDERS_VIEW" },
  { href: "/merchants", label: "المتاجر", permission: "MERCHANTS_REVIEW" },
  { href: "/orders", label: "الطلبات", permission: "ORDERS_VIEW" },
  { href: "/drivers", label: "المندوبون", permission: "ORDERS_MANAGE" },
  { href: "/finance", label: "المالية", permission: "FINANCE_VIEW" },
  { href: "/geo", label: "المحافظات", permission: "GEO_MANAGE" },
  { href: "/zones", label: "مناطق التوصيل", permission: "GEO_MANAGE" },
  { href: "/users", label: "المستخدمون", permission: "STAFF_MANAGE" },
  { href: "/staff", label: "الموظفون", permission: "STAFF_MANAGE" },
  { href: "/roles", label: "الأدوار", permission: "STAFF_MANAGE" },
  { href: "/audit", label: "السجل", permission: "STAFF_MANAGE" },
];

export function Shell({ children, title }: { children: ReactNode; title: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    setSession(readSession());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);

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
            <p className="text-[11px] text-white/70">{session.kind === "staff" ? "Gari Go · موظف" : "Gari Go · المالك"}</p>
            <h1 className="text-lg font-black">{session.name}</h1>
          </div>
          <button
            onClick={() => {
              clearSession();
              setSession(null);
              router.replace("/login");
            }}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold"
          >
            خروج
          </button>
        </div>
        <h2 className="mt-3 text-sm font-bold text-white/80">{title}</h2>
      </header>
      <nav ref={navRef} className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto overflow-y-hidden bg-white px-3 py-2 shadow-card">
        {TABS.filter((tab) => can(session, tab.permission)).map((tab) => {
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
