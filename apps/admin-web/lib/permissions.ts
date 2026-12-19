export const PERMISSION_LABEL_AR: Record<string, string> = {
  ORDERS_VIEW: "عرض الطلبات",
  ORDERS_MANAGE: "إدارة الطلبات",
  MERCHANTS_REVIEW: "مراجعة المتاجر",
  GEO_MANAGE: "إدارة المحافظات",
  FINANCE_VIEW: "عرض المالية",
  SETTLEMENTS_MANAGE: "إدارة التسويات",
  ACCOUNTS_VIEW: "عرض الحسابات",
  ACCOUNTS_MANAGE: "إدارة الحسابات وكلمات السر",
  STAFF_MANAGE: "إدارة الموظفين",
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_LABEL_AR);

export function can(session: { permissions?: string[] } | null, permission: string): boolean {
  if (!session) return false;
  if (session.permissions?.includes("*")) return true;
  return session.permissions?.includes(permission) ?? false;
}
