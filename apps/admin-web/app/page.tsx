"use client";

import { useEffect, useState } from "react";
import { Card, EmptyState, Price } from "@gari-go/ui-web";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

interface Overview {
  activeMerchants: number;
  orders: number;
  deliveredGmvMinor: number;
  commissionMinor: number;
}

interface MerchantRow {
  id: string;
  nameEn: string;
  status: string;
  governorate: string;
  commissionBps: number;
}

export default function AdminConsole() {
  const [token, setToken] = useState<string | null>(null);
  const [phone, setPhone] = useState("+201200000009");
  const [password, setPassword] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    const headers = { authorization: `Bearer ${token}` };
    void fetch(`${API}/admin/overview`, { headers }).then((r) => (r.ok ? r.json() : null)).then(setOverview);
    void fetch(`${API}/admin/merchants`, { headers }).then((r) => (r.ok ? r.json() : [])).then(setMerchants);
  }, [token]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone, password }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError("Sign-in failed");
      return;
    }
    setToken(body.accessToken);
  }

  if (!token) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5">
        <h1 className="mb-6 text-2xl font-extrabold">Gari Go Admin</h1>
        <form onSubmit={login} className="space-y-3">
          <input className="h-11 w-full rounded-xl border border-ink-300 px-3" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
          />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button className="h-11 w-full rounded-xl bg-brand-600 font-semibold text-white" type="submit">
            Sign in
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <h1 className="mb-6 text-2xl font-extrabold">Platform overview</h1>
      {overview ? (
        <section className="mb-6 grid gap-3 sm:grid-cols-4">
          <Card>
            <p className="text-xs text-ink-500">Active merchants</p>
            <p className="text-xl font-bold">{overview.activeMerchants}</p>
          </Card>
          <Card>
            <p className="text-xs text-ink-500">Orders</p>
            <p className="text-xl font-bold">{overview.orders}</p>
          </Card>
          <Card>
            <p className="text-xs text-ink-500">Delivered GMV</p>
            <Price minor={overview.deliveredGmvMinor} />
          </Card>
          <Card>
            <p className="text-xs text-ink-500">Commission earned</p>
            <Price minor={overview.commissionMinor} />
          </Card>
        </section>
      ) : null}

      <h2 className="mb-3 text-lg font-bold">Merchants</h2>
      {merchants.length === 0 ? (
        <EmptyState title="No merchants yet" />
      ) : (
        <table className="w-full overflow-hidden rounded-xl bg-white text-sm">
          <thead className="bg-ink-100 text-left text-xs uppercase text-ink-500">
            <tr>
              <th className="p-3">Merchant</th>
              <th className="p-3">Governorate</th>
              <th className="p-3">Status</th>
              <th className="p-3">Commission</th>
            </tr>
          </thead>
          <tbody>
            {merchants.map((m) => (
              <tr key={m.id} className="border-t border-ink-100">
                <td className="p-3 font-medium">{m.nameEn}</td>
                <td className="p-3">{m.governorate}</td>
                <td className="p-3">{m.status}</td>
                <td className="p-3">{(m.commissionBps / 100).toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
