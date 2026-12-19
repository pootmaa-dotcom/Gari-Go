"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

type Requirement = { field: string; labelAr: string; isRequired: boolean };
type Requirements = { BUSINESS: Requirement[]; INDIVIDUAL: Requirement[] };

const OPTIONS: Array<{ type: "BUSINESS" | "INDIVIDUAL"; title: string; note: string }> = [
  { type: "BUSINESS", title: "نشاط تجاري", note: "متجر أو شركة لها سجل تجاري وبطاقة ضريبية" },
  { type: "INDIVIDUAL", title: "فرد", note: "بائع فرد بدون سجل تجاري" },
];

/**
 * The seller picks who they are, and the list of documents they must provide
 * comes from the database, not from this screen. Changing the requirement list
 * in the console changes what this page asks for.
 */
export default function RegisterPage() {
  const [sellerType, setSellerType] = useState<"BUSINESS" | "INDIVIDUAL" | null>(null);
  const [requirements, setRequirements] = useState<Requirements | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [governorateCode, setGovernorateCode] = useState("");
  const [governorates, setGovernorates] = useState<Array<{ code: number; nameAr: string }>>([]);
  const [done, setDone] = useState<{ requirements: Requirement[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiFetch<Requirements>("/merchant/requirements").then(setRequirements).catch(() => setRequirements(null));
    void apiFetch<{ locations: Array<{ code: number; nameAr: string }> }>("/geo/locations")
      .then((res) => setGovernorates(res.locations ?? []))
      .catch(() => setGovernorates([]));
  }, []);

  const list = sellerType && requirements ? requirements[sellerType] : [];

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ requirements: Requirement[] }>("/merchant/apply", {
        method: "POST",
        body: { sellerType, nameAr: name, phone, governorateCode: Number(governorateCode) },
      });
      setDone({ requirements: res.requirements ?? [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إرسال الطلب");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <main className="mx-auto max-w-md px-4 pt-8">
        <h1 className="text-xl font-black">تم استلام طلبك</h1>
        <p className="mt-2 text-sm text-ink-600">
          حسابك جاهز كطلب متجر، ولا يمكن البيع قبل مراجعة الأوراق. المطلوب منك:
        </p>
        <ul className="mt-3 space-y-2">
          {done.requirements.map((requirement) => (
            <li key={requirement.field} className="rounded-2xl bg-white p-3 text-sm shadow-card">
              {requirement.labelAr}
            </li>
          ))}
        </ul>
        <Link href="/login" className="mt-5 flex h-12 items-center justify-center rounded-2xl bg-brand-600 text-sm font-bold text-ink-900">
          متابعة
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 pt-8">
      <h1 className="text-xl font-black">افتح متجرك على جاري جو</h1>
      <p className="mt-1 text-sm text-ink-500">اختر نوع البائع أولًا، وستظهر لك الأوراق المطلوبة.</p>

      <div className="mt-4 space-y-2">
        {OPTIONS.map((option) => {
          const active = sellerType === option.type;
          const needs = requirements?.[option.type] ?? [];
          return (
            <button
              key={option.type}
              onClick={() => setSellerType(option.type)}
              className={`w-full rounded-2xl border p-3 text-right ${
                active ? "border-brand-500 bg-brand-50" : "border-ink-100 bg-white"
              }`}
            >
              <p className="text-sm font-bold">{option.title}</p>
              <p className="text-[11px] text-ink-500">{option.note}</p>
              {needs.length > 0 ? (
                <p className="mt-2 text-[11px] text-ink-600">
                  المطلوب: {needs.map((need) => need.labelAr).join(" · ")}
                </p>
              ) : null}
            </button>
          );
        })}
      </div>

      {sellerType ? (
        <div className="mt-4 space-y-2 rounded-2xl bg-white p-3 shadow-card">
          <label className="block text-[11px] font-bold text-ink-600">اسم المتجر</label>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
            placeholder="مثال: بقالة النور"
          />
          <label className="block text-[11px] font-bold text-ink-600">رقم الموبايل</label>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="tel"
            className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
            placeholder="+2010…"
          />
          <label className="block text-[11px] font-bold text-ink-600">المحافظة</label>
          <select
            value={governorateCode}
            onChange={(event) => setGovernorateCode(event.target.value)}
            className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
          >
            <option value="">اختر المحافظة</option>
            {governorates.map((governorate) => (
              <option key={governorate.code} value={governorate.code}>
                {governorate.nameAr}
              </option>
            ))}
          </select>
          {list.length > 0 ? (
            <div className="rounded-xl bg-ink-100 p-2">
              <p className="text-[11px] font-bold text-ink-600">الأوراق التي ستُطلب منك بعد التسجيل:</p>
              <ul className="mt-1 list-inside list-disc text-[11px] text-ink-600">
                {list.map((requirement) => (
                  <li key={requirement.field}>{requirement.labelAr}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {error ? <p className="text-[11px] font-bold text-danger">{error}</p> : null}
          <button
            disabled={busy || name.trim().length === 0 || phone.trim().length === 0 || !governorateCode}
            onClick={submit}
            className="w-full rounded-xl bg-brand-600 py-2 text-sm font-bold text-ink-900 disabled:opacity-50"
          >
            إرسال الطلب
          </button>
        </div>
      ) : null}

      <Link href="/login" className="mt-4 block text-center text-xs text-ink-500">
        عندي متجر بالفعل — تسجيل الدخول
      </Link>
    </main>
  );
}
