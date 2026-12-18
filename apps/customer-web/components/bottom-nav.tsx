"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cartCount, useCart } from "@/lib/cart";
import { Icon } from "@gari-go/ui-web";

const ITEMS = [
  { href: "/", label: "الرئيسية", icon: "home" },
  { href: "/orders", label: "طلباتي", icon: "receipt" },
  { href: "/cart", label: "السلة", icon: "cart" },
  { href: "/account", label: "حسابي", icon: "user" },
];

export function BottomNav() {
  const pathname = usePathname();
  const cart = useCart();
  const count = cartCount(cart);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] border-t border-ink-100 bg-white/95 backdrop-blur">
      <ul className="flex items-stretch justify-between px-2 py-1.5">
        {ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold ${
                  active ? "text-accent-700" : "text-ink-500"
                }`}
              >
                <Icon name={item.icon} size={20} />
                {item.label}
                {item.href === "/cart" && count > 0 ? (
                  <span className="absolute -top-0.5 left-1/2 translate-x-3 rounded-full bg-brand-600 px-1.5 text-[10px] text-ink-900">
                    {count}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
