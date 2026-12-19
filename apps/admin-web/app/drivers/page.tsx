"use client";
import { useCallback, useEffect, useState } from "react";
import { Ltr, Price } from "@gari-go/ui-web";
import { STATUS_AR, apiFetch, type AdminOrder } from "@/lib/api";
import type { AdminGovernorateRow } from "@/lib/geo";
import { Shell } from "@/components/shell";

interface DriverRow {
  id: string;
  fullName: string;
  phone: string;
  governorateCode: number;
  governorate: string;
  area: string | null;
  isActive: boolean;
  cashHeldMinor: number;
  outstandingMinor: number;
}

interface UnitRow {
  id: string;
  level: string;
  nameAr: string;
}

/** Orders a driver can be sent on: accepted by the merchant, not yet carried. */
const ASSIGNABLE = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"];

export default function DriversPage() {
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [governorates, setGovernorates] = useState<AdminGovernorateRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [govCode, setGovCode] = useState("19");
  const [unitId, setUnitId] = useState("");

  const load = useCallback(() => {
    void apiFetch<DriverRow[]>("/admin/drivers").then(setDrivers).catch((e) => setError(String(e.message)));
    void apiFetch<AdminOrder[]>("/admin/orders").then(setOrders).catch(() => setOrders([]));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    void apiFetch<{ governorates: AdminGovernorateRow[] }>("/admin/geo")
      .then((data) => setGovernorates(data.governorates))
      .catch(() => setGovernorates([]));
  }, []);

  useEffect(() => {
    setUnitId("");
    void apiFetch<{ units: UnitRow[] }>(`/geo/governorates/${govCode}/units`)
      .then((data) => setUnits(data.units))
      .catch(() => setUnits([]));
  }, [govCode]);

  async function createDriver() {
    setBusy("create");
    setError(null);
    try {
      await apiFetch("/admin/drivers", {
        method: "POST",
        body: { fullName, phone, password, governorateCode: Number(govCode), adminUnitId: unitId || null },
      });
      setFullName("");
      setPhone("");
      setPassword("");
      load();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  async function toggle(driver: DriverRow) {
    setBusy(driver.id);
    setError(null);
    try {
      await apiFetch(`/admin/drivers/${driver.id}`, { method: "PATCH", body: { isActive: !driver.isActive } });
      load();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  async function assign(order: AdminOrder) {
    const driverId = picked[order.id] ?? "";
    if (!driverId) return;
    setBusy(order.id);
    setError(null);
    try {
      await apiFetch(`/admin/orders/${order.id}/assign`, { method: "POST", body: { driverId } });
      load();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  async function cashIn(driver: DriverRow) {
    const answer = window.prompt(`المبلغ المستلم من ${driver.fullName} بالجنيه (المستحق ${(driver.outstandingMinor / 100).toFixed(2)})`);
    if (!answer) return;
    const minor = Math.round(Number(answer) * 100);
    setBusy(driver.id);
    setError(null);
    try {
      await apiFetch(`/admin/drivers/${driver.id}/cash-in`, { method: "POST", body: { amountMinor: minor } });
      load();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(null);
    }
  }

  const waiting = orders.filter((o) => !o.driver && ASSIGNABLE.includes(o.status));
  const activeDrivers = drivers.filter((d) => d.isActive);

  return (
    <Shell title="المندوبون والتوزيع">
      {error ? <p className="mb-3 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">{error}</p> : null}

      <section className="rounded-2xl bg-white p-3 shadow-card">
        <h3 className="mb-2 text-sm font-bold">مندوب جديد</h3>
        <div className="space-y-2">
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="الاسم"
            className="h-10 w-full rounded-xl border border-ink-300 px-3 text-xs"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
            inputMode="tel"
            className="h-10 w-full rounded-xl border border-ink-300 px-3 text-xs"
          />
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="كلمة المرور"
            type="password"
            className="h-10 w-full rounded-xl border border-ink-300 px-3 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={govCode}
              onChange={(e) => setGovCode(e.target.value)}
              className="h-10 flex-1 rounded-xl border border-ink-300 px-2 text-xs"
            >
              {governorates.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.nameAr}
                </option>
              ))}
            </select>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="h-10 flex-1 rounded-xl border border-ink-300 px-2 text-xs"
            >
              <option value="">بدون مركز</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nameAr}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={createDriver}
            disabled={busy === "create" || !fullName || !phone || !password}
            className="h-10 w-full rounded-xl bg-brand-600 text-xs font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500"
          >
            إضافة المندوب
          </button>
        </div>
      </section>

      <section className="mt-4">
        <h3 className="mb-2 text-sm font-bold">المندوبون والنقدية معهم</h3>
        <div className="space-y-2">
          {drivers.map((driver) => (
            <div key={driver.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-bold">{driver.fullName}</p>
                  <p className="text-[11px] text-ink-500">
                    <Ltr>{driver.phone}</Ltr>
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-500">
                    {driver.governorate}
                    {driver.area ? ` · ${driver.area}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    driver.isActive ? "bg-accent-50 text-accent-700" : "bg-ink-100 text-ink-500"
                  }`}
                >
                  {driver.isActive ? "يعمل" : "موقوف"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between rounded-xl bg-ink-100 px-3 py-2">
                <span className="text-[11px] text-ink-600">مستحق على المندوب</span>
                <Price minor={driver.outstandingMinor} locale="ar" />
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => cashIn(driver)}
                  disabled={busy === driver.id || driver.outstandingMinor <= 0}
                  className="h-9 flex-1 rounded-xl bg-brand-600 text-[11px] font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500"
                >
                  استلام نقدية
                </button>
                <button
                  onClick={() => toggle(driver)}
                  disabled={busy === driver.id}
                  className="h-9 flex-1 rounded-xl border border-ink-300 text-[11px] font-bold text-ink-700"
                >
                  {driver.isActive ? "إيقاف" : "تفعيل"}
                </button>
              </div>
            </div>
          ))}
          {drivers.length === 0 ? <p className="rounded-2xl bg-white p-4 text-center text-xs text-ink-500">لا مندوبين بعد</p> : null}
        </div>
      </section>

      <section className="mt-4">
        <h3 className="mb-2 text-sm font-bold">طلبات تنتظر مندوبًا</h3>
        <div className="space-y-2">
          {waiting.map((order) => (
            <div key={order.id} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{order.code}</p>
                <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-bold text-accent-700">
                  {STATUS_AR[order.status] ?? order.status}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-500">
                {order.merchant} · {order.itemCount} صنف
              </p>
              <div className="mt-2 flex items-center gap-2">
                <select
                  value={picked[order.id] ?? ""}
                  onChange={(e) => setPicked({ ...picked, [order.id]: e.target.value })}
                  className="h-9 flex-1 rounded-xl border border-ink-300 px-2 text-[11px]"
                >
                  <option value="">اختر مندوبًا</option>
                  {activeDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => assign(order)}
                  disabled={busy === order.id || !picked[order.id]}
                  className="h-9 rounded-xl bg-brand-600 px-4 text-[11px] font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500"
                >
                  توزيع
                </button>
              </div>
            </div>
          ))}
          {waiting.length === 0 ? <p className="rounded-2xl bg-white p-4 text-center text-xs text-ink-500">لا طلبات تنتظر</p> : null}
        </div>
      </section>

      <section className="mt-4">
        <h3 className="mb-2 text-sm font-bold">مع مندوب الآن</h3>
        <div className="space-y-2">
          {orders
            .filter((o) => o.driver)
            .map((order) => (
              <div key={order.id} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-card">
                <div>
                  <p className="text-xs font-bold">{order.code}</p>
                  <p className="text-[11px] text-ink-500">{order.driver?.fullName}</p>
                </div>
                <span className="text-[11px] font-bold text-ink-700">
                  {order.driver?.deliveryStatus === "DELIVERED" ? "تم التسليم" : order.driver?.deliveryStatus === "PICKED_UP" ? "استلم" : "في الطريق إليه"}
                </span>
              </div>
            ))}
          {orders.filter((o) => o.driver).length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-center text-xs text-ink-500">لا شيء</p>
          ) : null}
        </div>
      </section>
    </Shell>
  );
}
