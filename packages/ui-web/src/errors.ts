/**
 * The API speaks English, because its messages are also read by developers and
 * logs. Every screen here is Arabic, and a raw "phone is too long" on a phone
 * screen is a dead end for the person reading it. This maps what the API says
 * onto something a customer or a seller can act on, and keeps the status codes
 * meaningful.
 */
export function arabicError(message: string, status?: number): string {
  const raw = String(message ?? "").trim();
  const lower = raw.toLowerCase();

  if (status === 401) return "بيانات الدخول غير صحيحة";
  if (status === 403) return "لا تملك صلاحية لهذا الإجراء";
  if (status === 404) return "العنصر غير موجود";
  if (status === 429) return "محاولات كثيرة في وقت قصير، جرّب بعد قليل";
  if (status !== undefined && status >= 500) return "حدث خطأ عندنا، جرّب مرة أخرى";

  if (lower.includes("egyptian mobile")) return "رقم الموبايل غير صحيح، اكتبه بالصيغة 01xxxxxxxxx";
  if (lower.includes("too short")) return "القيمة أقصر من المسموح";
  if (lower.includes("too long")) return "القيمة أطول من المسموح";
  if (lower.includes("must be an integer")) return "أدخل رقمًا صحيحًا";
  if (lower.includes("is required")) return "هذا الحقل مطلوب";
  if (lower.includes("not a valid")) return "قيمة غير صحيحة";
  if (lower.includes("password")) return "كلمة السر لا تحقق الشروط المطلوبة";
  if (lower.includes("already exists")) return "هذا موجود بالفعل";
  if (lower.includes("not found")) return "العنصر غير موجود";
  if (lower.includes("not yours")) return "هذا العنصر ليس لك";
  if (lower.includes("cannot") || lower.includes("illegal")) return "هذا الإجراء غير مسموح في الحالة الحالية";

  // Nothing matched: an Arabic screen shows a generic line, and the detail is
  // still in the response for whoever debugs it.
  return raw && /[\u0600-\u06FF]/.test(raw) ? raw : "تعذر إتمام العملية، جرّب مرة أخرى";
}
