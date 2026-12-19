"use client";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Shell } from "@/components/shell";
import { NoAccess } from "@/components/no-access";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string;
  actorEmail: string | null;
  ip: string | null;
  createdAt: string;
}

const ACTION_AR: Record<string, string> = {
  ACCOUNT_PASSWORD_RESET: "تعيين كلمة سر حساب",
  ACCOUNT_ACTIVATED: "تفعيل حساب",
  ACCOUNT_DEACTIVATED: "إيقاف حساب",
  ACCOUNT_UNLOCKED: "فك قفل حساب",
  STAFF_ACCOUNT_PASSWORD_RESET: "تعيين كلمة سر موظف",
  STAFF_ACCOUNT_ACTIVATED: "تفعيل موظف",
  STAFF_ACCOUNT_DEACTIVATED: "إيقاف موظف",
  STAFF_ACCOUNT_UNLOCKED: "فك قفل موظف",
  PASSWORD_CHANGED: "تغيير كلمة سر",
  PASSWORD_CHANGED_AFTER_RESET: "اختيار كلمة سر بعد التعيين",
  LOGIN_PASSWORD_CHANGE_REQUIRED: "دخول ينتظر تغيير كلمة السر",
  STAFF_CREATED: "إنشاء موظف",
  STAFF_UPDATED: "تعديل موظف",
  STAFF_DEACTIVATED: "إيقاف موظف",
  ROLE_CREATED: "إنشاء دور",
  ROLE_PERMISSIONS_CHANGED: "تغيير صلاحيات دور",
  MERCHANT_STATUS_CHANGED: "تغيير حالة متجر",
  ORDER_STATUS_CHANGED_BY_ADMIN: "تغيير حالة طلب",
  COMMISSION_RULE_CREATED: "قاعدة عمولة جديدة",
  SETTLEMENT_PAID: "تحويل تسوية",
  GEO_UNIT_CREATED: "إضافة منطقة",
  GEO_UNIT_UPDATED: "تعديل منطقة",
  GOVERNORATE_UPDATED: "تعديل محافظة",
};

export default function AuditPage() {
  const [forbidden, setForbidden] = useState(false);
  const [rows, setRows] = useState<AuditRow[]>([]);

  useEffect(() => {
    void apiFetch<AuditRow[]>("/admin/audit?limit=100")
      .then(setRows)
      .catch((e) => {
        if ((e as { status?: number }).status === 403) setForbidden(true);
        setRows([]);
      });
  }, []);

  if (forbidden) return <NoAccess title="صلاحيات" />;
  return (
    <Shell title="سجل العمليات">
      <div className="space-y-1.5">
        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center text-xs text-ink-500">
            لا توجد عمليات مسجلة
          </p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="rounded-xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">{ACTION_AR[row.action] ?? row.action}</p>
                <span className="text-[10px] text-ink-500" dir="ltr">
                  {new Date(row.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-500">
                {row.actorName}
                {row.actorEmail && row.actorEmail !== row.actorName ? ` · ${row.actorEmail}` : ""} · {row.entityType}
                {row.ip ? ` · ${row.ip}` : ""}
              </p>
            </div>
          ))
        )}
      </div>
    </Shell>
  );
}
