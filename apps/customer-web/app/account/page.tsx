"use client";
import { useEffect, useState } from "react";
import { Ltr } from "@gari-go/ui-web";
import { apiFetch, clearSession, readSession, saveSession, type AddressRow, type Session } from "@/lib/api";
import { BottomNav } from "@/components/bottom-nav";

export default function AccountPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [addresses, setAddresses] = useState<AddressRow[]>([]);
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [addressForm, setAddressForm] = useState({ open: false, areaId: "", street: "", building: "", label: "", phone: "" });
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressBusy, setAddressBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const current = readSession();
    setSession(current);
    if (current) {
      void apiFetch<AddressRow[]>("/auth/me/addresses")
        .then(setAddresses)
        .catch(() => setAddresses([]));
    }
  }, []);

  useEffect(() => {
    void apiFetch<{ locations: Array<{ nameAr: string; units: Array<{ id: string; nameAr: string; children: Array<{ id: string; nameAr: string }> }> }> }>("/geo/locations")
      .then((data) => {
        const flat: { id: string; name: string }[] = [];
        for (const gov of data.locations) {
          for (const unit of gov.units) {
            if (unit.children.length === 0) flat.push({ id: unit.id, name: `${gov.nameAr} · ${unit.nameAr}` });
            for (const child of unit.children) flat.push({ id: child.id, name: `${gov.nameAr} · ${unit.nameAr} · ${child.nameAr}` });
          }
        }
        setAreas(flat);
      })
      .catch(() => setAreas([]));
  }, []);

  async function addAddress(event: React.FormEvent) {
    event.preventDefault();
    setAddressBusy(true);
    setAddressError(null);
    try {
      await apiFetch("/auth/me/addresses", {
        method: "POST",
        body: {
          adminUnitId: addressForm.areaId,
          street: addressForm.street,
          building: addressForm.building || undefined,
          label: addressForm.label || undefined,
          phone: addressForm.phone || undefined,
        },
      });
      setAddressForm({ open: false, areaId: "", street: "", building: "", label: "", phone: "" });
      setAddresses(await apiFetch<AddressRow[]>("/auth/me/addresses"));
    } catch (e) {
      setAddressError(e instanceof Error ? e.message : "تعذر إضافة العنوان");
    } finally {
      setAddressBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = mode === "login" ? { phone, password } : { phone, password, fullName };
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: Session["user"] }>(
        mode === "login" ? "/auth/login" : "/auth/register",
        { method: "POST", body },
      );
      // Nothing secret is stored: the API set httpOnly cookies, so the app keeps
      // only who is signed in.
      const next: Session = { user: data.user };
      saveSession(next);
      setSession(next);
      const rows = await apiFetch<AddressRow[]>("/auth/me/addresses");
      setAddresses(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return (
      <main className="px-4 pt-6">
        <h1 className="mb-1 text-xl font-extrabold">{mode === "login" ? "تسجيل الدخول" : "حساب جديد"}</h1>
        <p className="mb-4 text-sm text-ink-500">أدخل رقم موبايلك المصري</p>
        <form onSubmit={submit} className="space-y-3">
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+2010…"
            inputMode="tel"
          />
          {mode === "register" ? (
            <input
              className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="الاسم"
            />
          ) : null}
          <input
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="كلمة السر"
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button
            disabled={busy}
            className="h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-ink-900 disabled:bg-ink-300"
          >
            {busy ? "…" : mode === "login" ? "دخول" : "إنشاء الحساب"}
          </button>
        </form>
        <button onClick={() => setMode(mode === "login" ? "register" : "login")} className="mt-3 w-full text-xs text-accent-700 underline">
          {mode === "login" ? "ليس لديك حساب؟ سجّل الآن" : "لديك حساب؟ سجّل الدخول"}
        </button>
        <BottomNav />
      </main>
    );
  }

  return (
    <main className="px-4 pt-6">
      <div className="rounded-3xl bg-brand-600 p-5 text-ink-900">
        <p className="text-xs text-white/80">مرحبًا</p>
        <h1 className="text-xl font-black">{session.user.fullName}</h1>
        <p className="text-xs text-white/80">
          <Ltr>{session.user.phone}</Ltr>
        </p>
      </div>

      <div className="mb-2 mt-5 flex items-center justify-between">
        <h2 className="text-sm font-bold">عناويني</h2>
        <button
          onClick={() => setAddressForm({ ...addressForm, open: !addressForm.open })}
          className="rounded-xl bg-brand-500 px-3 py-1.5 text-[11px] font-bold text-ink-900"
        >
          {addressForm.open ? "إلغاء" : "إضافة عنوان"}
        </button>
      </div>

      {addressForm.open ? (
        <form onSubmit={addAddress} className="mb-3 space-y-2 rounded-2xl bg-white p-3 shadow-card">
          <select
            value={addressForm.areaId}
            onChange={(e) => setAddressForm({ ...addressForm, areaId: e.target.value })}
            className="h-11 w-full rounded-xl border border-ink-300 bg-white px-3 text-sm"
            required
          >
            <option value="">اختر المنطقة</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>{area.name}</option>
            ))}
          </select>
          <input
            value={addressForm.street}
            onChange={(e) => setAddressForm({ ...addressForm, street: e.target.value })}
            placeholder="الشارع"
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
            required
          />
          <input
            value={addressForm.building}
            onChange={(e) => setAddressForm({ ...addressForm, building: e.target.value })}
            placeholder="رقم العمارة (اختياري)"
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
          />
          <input
            value={addressForm.label}
            onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
            placeholder="اسم العنوان، مثل المنزل (اختياري)"
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
          />
          <input
            value={addressForm.phone}
            onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })}
            placeholder="رقم للتواصل (اختياري)"
            inputMode="tel"
            className="h-11 w-full rounded-xl border border-ink-300 px-3 text-sm"
          />
          {addressError ? <p className="text-xs font-bold text-danger">{addressError}</p> : null}
          <button
            type="submit"
            disabled={addressBusy}
            className="h-11 w-full rounded-xl bg-brand-500 text-sm font-bold text-ink-900 disabled:bg-ink-200 disabled:text-ink-500"
          >
            {addressBusy ? "…" : "حفظ العنوان"}
          </button>
        </form>
      ) : null}
      {addresses.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-ink-300 p-4 text-xs text-ink-500">لا يوجد عنوان محفوظ</p>
      ) : (
        <ul className="space-y-2">
          {addresses.map((address) => (
            <li key={address.id} className="rounded-2xl border border-ink-100 p-3">
              <p className="text-sm font-bold">
                {address.label} {address.isDefault ? <span className="text-[11px] text-accent-700">· افتراضي</span> : null}
              </p>
              <p className="text-xs text-ink-500">
                {address.area.nameAr} — {address.street}
              </p>
            </li>
          ))}
        </ul>
      )}

      <button
        onClick={() => {
          clearSession();
          setSession(null);
        }}
        className="mt-6 w-full rounded-xl border border-ink-300 py-3 text-sm font-semibold text-ink-700"
      >
        تسجيل الخروج
      </button>
      <BottomNav />
    </main>
  );
}
