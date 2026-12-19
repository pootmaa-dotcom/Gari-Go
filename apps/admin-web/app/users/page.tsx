"use client";
import { useEffect, useState } from "react";
import { apiFetch, type UserRow } from "@/lib/api";
import { Shell } from "@/components/shell";

const ROLE_AR: Record<string, string> = {
  CUSTOMER: "زبون",
  MERCHANT_USER: "تاجر",
  DRIVER: "مندوب",
  ADMIN: "إدارة",
  SUPPORT: "دعم",
};

export default function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([]);

  useEffect(() => {
    void apiFetch<UserRow[]>("/admin/users").then(setRows).catch(() => setRows([]));
  }, []);

  return (
    <Shell title={`المستخدمون (${rows.length})`}>
      <div className="space-y-2">
        {rows.map((user) => (
          <div key={user.id} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-card">
            <div>
              <p className="text-sm font-bold">{user.fullName}</p>
              <p className="text-[11px] text-ink-500">
                {user.phone}
                {user.merchant ? ` · ${user.merchant}` : ""}
              </p>
            </div>
            <div className="text-left">
              <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold text-ink-700">
                {ROLE_AR[user.role] ?? user.role}
              </span>
              <p className="mt-1 text-[10px] text-ink-500">{user.isActive ? "نشط" : "موقوف"}</p>
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
