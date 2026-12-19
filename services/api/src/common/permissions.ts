/**
 * The permission vocabulary. One list, used by the guards, the seed, the admin
 * screens and the smoke test, so a typo cannot silently grant or deny access.
 */
export const PERMISSIONS = {
  ORDERS_VIEW: "ORDERS_VIEW",
  ORDERS_MANAGE: "ORDERS_MANAGE",
  MERCHANTS_REVIEW: "MERCHANTS_REVIEW",
  GEO_MANAGE: "GEO_MANAGE",
  FINANCE_VIEW: "FINANCE_VIEW",
  SETTLEMENTS_MANAGE: "SETTLEMENTS_MANAGE",
  /// See accounts: customers, merchants' people, drivers, staff.
  ACCOUNTS_VIEW: "ACCOUNTS_VIEW",
  /// Act on an account: set its password, activate or deactivate it, clear a
  /// lockout. Deliberately separate from FINANCE_VIEW and STAFF_MANAGE, so a
  /// support person can help someone without seeing money or editing roles.
  ACCOUNTS_MANAGE: "ACCOUNTS_MANAGE",
  STAFF_MANAGE: "STAFF_MANAGE",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

export const PERMISSION_LABEL_AR: Record<Permission, string> = {
  ORDERS_VIEW: "عرض الطلبات",
  ORDERS_MANAGE: "إدارة الطلبات وتغيير حالتها",
  MERCHANTS_REVIEW: "مراجعة المتاجر واعتمادها",
  GEO_MANAGE: "إدارة المحافظات والمناطق",
  FINANCE_VIEW: "عرض المالية",
  SETTLEMENTS_MANAGE: "إدارة التسويات والتحويلات",
  ACCOUNTS_VIEW: "عرض الحسابات",
  ACCOUNTS_MANAGE: "إدارة الحسابات وكلمات السر",
  STAFF_MANAGE: "إدارة الموظفين والأدوار",
};

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && (ALL_PERMISSIONS as string[]).includes(value);
}
