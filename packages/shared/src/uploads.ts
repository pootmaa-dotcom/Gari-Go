/**
 * Upload limits, in one place, because a limit shown on a screen and a limit
 * enforced on the server must be the same number. They were not, once: the
 * label said 5 in Arabic-Indic digits and read as a zero.
 */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

/** What a seller document may be, and the extension it is stored under. */
export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

/**
 * A size a person can read, in Latin digits like every other number on the
 * screen. Small files stay in kilobytes and never round down to zero.
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 كيلوبايت";
  if (bytes >= MAX_UPLOAD_BYTES || bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1).replace(/\.0$/, "")} ميجابايت`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`;
}
