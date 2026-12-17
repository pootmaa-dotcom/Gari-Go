"use client";

import { useEffect, useState } from "react";
import { Card, EmptyState, Price, StatusBadge } from "@gari-go/ui-web";
import { readSession, saveSession, type Session } from "@/lib/session";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

interface OrderRow {
  id: string;
  code: string;
  status: string;
  totalMinor: number;
  merchantNetMinor: number;
}

interface Balance {
  availableMinor: number;
  pendingMinor: number;
  lifetimeCommissionMinor: number;
}

export default function MerchantConsole() {
  const [session, setSession] = useState<Session | null>(null);
  const [phone, setPhone] = useState("+201000000001");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [balance, setBalance] = useState<Balance | null>(null);

  useEffect(() => {
    setSession(readSession());
  }, []);

  useEffect(() => {
    if (!session) return;
    const headers = {
      authorization: `Bearer ${session.accessToken}`,
      "x-merchant-id": session.merchantId,
    };
    void fetch(`${API}/merchant/orders`, { headers })
      .then((r) => (r.ok ? r.json() : []))
      .then(setOrders)
      .catch(() => setOrders([]));
    void fetch(`${API}/merchant/finance/balance`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then(setBalance)
      .catch(() => setBalance(null));
  }, [session]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone, password }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(typeof body.message === "string" ? body.message : "تعذر تسجيل الدخول");
      return;
    }
    const merchantId = body.user?.merchantIds?.[0];
    if (!merchantId) {
      setError("هذا الحساب ليس مرتبطًا بأي متجر");
      return;
    }
    const next: Session = {
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      merchantId,
      name: body.user.fullName,
    };
    saveSession(next);
    setSession(next);
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5">
        <h1 className="mb-1 text-2xl font-extrabold">لوحة التاجر</h1>
        <p className="mb-6 text-sm text-ink-500">Gari Go Merchant</p>
        <form onSubmit={login} className="space-y-3">
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
            inputMode="tel"
          />
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="كلمة السر"
          />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button className="h-11 w-full rounded-xl bg-brand-600 font-semibold text-white" type="submit">
            دخول
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-5 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">لوحة التاجر</h1>
          <p className="text-sm text-ink-500">{session.name}</p>
        </div>
        <button
          className="text-sm text-ink-500 underline"
          onClick={() => {
            window.localStorage.clear();
            setSession(null);
          }}
        >
          خروج
        </button>
      </header>

      {balance ? (
        <section className="mb-6 grid gap-3 sm:grid-cols-3">
          <Card>
            <p className="text-xs text-ink-500">متاح للتحويل</p>
            <Price minor={balance.availableMinor} locale="ar" />
          </Card>
          <Card>
            <p className="text-xs text-ink-500">قيد التسوية</p>
            <Price minor={balance.pendingMinor} locale="ar" />
          </Card>
          <Card>
            <p className="text-xs text-ink-500">عمولات مدفوعة</p>
            <Price minor={balance.lifetimeCommissionMinor} locale="ar" />
          </Card>
        </section>
      ) : null}

      <h2 className="mb-3 text-lg font-bold">الطلبات</h2>
      {orders.length === 0 ? (
        <EmptyState title="لا توجد طلبات بعد" description="ستظهر الطلبات الجديدة هنا مباشرة." />
      ) : (
        <ul className="space-y-2">
          {orders.map((order) => (
            <li key={order.id} className="flex items-center justify-between rounded-xl bg-white p-4">
              <div>
                <p className="font-semibold">{order.code}</p>
                <p className="text-sm text-ink-500">
                  صافي لك: <Price minor={order.merchantNetMinor} locale="ar" />
                </p>
              </div>
              <StatusBadge status={order.status} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
