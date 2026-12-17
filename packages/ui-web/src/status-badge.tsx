const COLORS: Record<string, string> = {
  AWAITING_MERCHANT: "bg-amber-100 text-amber-800",
  CONFIRMED: "bg-blue-100 text-blue-800",
  PREPARING: "bg-blue-100 text-blue-800",
  READY_FOR_PICKUP: "bg-indigo-100 text-indigo-800",
  OUT_FOR_DELIVERY: "bg-indigo-100 text-indigo-800",
  DELIVERED: "bg-emerald-100 text-emerald-800",
  CANCELLED_BY_CUSTOMER: "bg-ink-100 text-ink-700",
  CANCELLED_BY_MERCHANT: "bg-ink-100 text-ink-700",
  CANCELLED_BY_PLATFORM: "bg-ink-100 text-ink-700",
  REFUNDED: "bg-purple-100 text-purple-800",
};

export function StatusBadge({ status }: { status: string }) {
  const color = COLORS[status] ?? "bg-ink-100 text-ink-700";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
      {status.replaceAll("_", " ").toLowerCase()}
    </span>
  );
}
