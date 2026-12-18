"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabs({ items }: { items: Array<{ href: string; label: string }> }) {
  const pathname = usePathname();
  return (
    <nav className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition ${
              active ? "bg-brand-600 text-ink-900" : "bg-white text-ink-700 ring-1 ring-ink-100"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
