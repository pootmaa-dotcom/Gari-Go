"use client";
import { useEffect, useState } from "react";

export interface CartLine {
  productId: string;
  nameAr: string;
  priceMinor: number;
  quantity: number;
  imageUrl?: string | null;
}

export interface Cart {
  merchantSlug: string;
  merchantNameAr: string;
  lines: CartLine[];
}

const KEY = "gari-go.cart";
const EVENT = "gari-go:cart";

export function readCart(): Cart | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Cart;
  } catch {
    return null;
  }
}

export function writeCart(cart: Cart | null): void {
  if (cart === null || cart.lines.length === 0) window.localStorage.removeItem(KEY);
  else window.localStorage.setItem(KEY, JSON.stringify(cart));
  window.dispatchEvent(new Event(EVENT));
}

export function addLine(merchant: { slug: string; nameAr: string }, line: CartLine): void {
  const current = readCart();
  const cart: Cart =
    current && current.merchantSlug === merchant.slug
      ? current
      : { merchantSlug: merchant.slug, merchantNameAr: merchant.nameAr, lines: [] };
  const existing = cart.lines.find((l) => l.productId === line.productId);
  if (existing) existing.quantity += line.quantity;
  else cart.lines.push(line);
  writeCart(cart);
}

export function setQuantity(productId: string, quantity: number): void {
  const cart = readCart();
  if (!cart) return;
  cart.lines = cart.lines
    .map((l) => (l.productId === productId ? { ...l, quantity } : l))
    .filter((l) => l.quantity > 0);
  writeCart(cart);
}

export function cartTotal(cart: Cart | null): number {
  if (!cart) return 0;
  return cart.lines.reduce((sum, l) => sum + l.priceMinor * l.quantity, 0);
}

export function cartCount(cart: Cart | null): number {
  if (!cart) return 0;
  return cart.lines.reduce((sum, l) => sum + l.quantity, 0);
}

/** Live cart state for a client component. */
export function useCart(): Cart | null {
  const [cart, setCart] = useState<Cart | null>(null);
  useEffect(() => {
    setCart(readCart());
    const onChange = () => setCart(readCart());
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);
  return cart;
}
