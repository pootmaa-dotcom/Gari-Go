import { Shell } from "./shell";

/**
 * A page the signed-in staff member may not open. Without this, a 403 rendered
 * as an empty list, which reads as "there is no staff" or "nothing is
 * configured" - a statement about the data when the truth is about permission.
 */
export function NoAccess({ title }: { title: string }) {
  return (
    <Shell title={title}>
      <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center">
        <p className="text-sm font-bold text-ink-900">لا تملك صلاحية فتح هذه الصفحة</p>
        <p className="mt-1 text-xs text-ink-500">صلاحيات حسابك لا تشمل هذا القسم. اطلب من مدير المنصة إضافتها إن كنت تحتاجها.</p>
      </div>
    </Shell>
  );
}
