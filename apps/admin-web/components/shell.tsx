"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { clearSession, readSession, type Session } from "@/lib/api";

const TABS = [
  { href: "/", label: "الرئيسية" },
  { href: "/merchants", label: "المتاجر" },
  { href: "/orders", label: "الطلبات" },
  { href: "/finance", label: "المالية" },
  { href: "/geo", label: "المحافظات" },
  { href: "/zones", label: "مناطق التوصيل" },
  { href: "/users", label: "المستخدمون" },
];

export function Shell({ children, title }: { children: ReactNode; title: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setSession(readSession());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);

  if (!ready) return <div className="p-6 text-sm text-ink-500">…</div>;
  if (!session) return null;

  return (
    <div className="min-h-screen bg-ink-100">
      <header className="bg-ink-900 px-4 pb-4 pt-5 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] text-white/70">Gari Go · لوحة الإدارة</p>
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
      <nav className="no-scrollbar flex gap-1.5 overflow-x-auto bg-white px-3 py-2 shadow-card">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold ${
                active ? "bg-brand-600 text-white" : "bg-ink-100 text-ink-700"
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
