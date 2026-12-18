"use client";
import { useCallback, useEffect, useState } from "react";
import { MAX_UPLOAD_MB, formatFileSize } from "@gari-go/shared";
import { Ltr } from "@gari-go/ui-web";
import { API_URL, apiFetch, readCsrf } from "@/lib/api";
import { Shell } from "@/components/shell";

type Document = {
  field: string;
  labelAr: string;
  isRequired: boolean;
  status: "MISSING" | "PENDING" | "APPROVED" | "REJECTED";
  value: string | null;
  documentUrl: string | null;
  hasFile: boolean;
  fileName: string | null;
  fileMime: string | null;
  fileSizeBytes: number | null;
  note: string | null;
};

const STATUS_AR: Record<Document["status"], { label: string; className: string }> = {
  MISSING: { label: "لم يُرسل", className: "bg-danger/10 text-danger" },
  PENDING: { label: "قيد المراجعة", className: "bg-accent-50 text-accent-700" },
  APPROVED: { label: "مقبول", className: "bg-success/10 text-success" },
  REJECTED: { label: "مرفوض", className: "bg-danger/10 text-danger" },
};

/**
 * The papers a seller owes, with their state. Rejection notes are shown to the
 * seller as written, because a refusal without a reason is useless to them.
 */
export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { value: string; url: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiFetch<Document[]>("/merchant/verifications")
      .then((rows) => setDocuments(rows))
      .catch(() => setDocuments([]));
  }, []);
  useEffect(load, [load]);

  /** The file goes up as itself; the server decides what it may be and how big. */
  async function upload(field: string, file: File) {
    setBusy(field);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/merchant/verifications/${field}/file`, {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": file.type || "application/octet-stream",
          // the original name, URI-encoded so a header carries it safely
          "x-file-name": encodeURIComponent(file.name),
          "x-csrf-token": readCsrf(),
        },
        body: await file.arrayBuffer(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(Array.isArray(body?.message) ? body.message.join(", ") : (body?.message ?? `HTTP ${res.status}`));
      }
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر رفع الملف");
    } finally {
      setBusy(null);
    }
  }

  async function submit(field: string) {
    const draft = drafts[field];
    if (!draft) return;
    setBusy(field);
    setError(null);
    try {
      await apiFetch(`/merchant/verifications/${field}`, {
        method: "POST",
        body: { value: draft.value || undefined, documentUrl: draft.url || undefined },
      });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إرسال الورقة");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Shell title="أوراق المتجر">
      <p className="mb-3 rounded-2xl bg-white p-3 text-[11px] leading-5 text-ink-600 shadow-card">
        لا يمكن نشر المتجر قبل قبول هذه الأوراق. المطلوب يختلف حسب نوع البائع الذي اخترته عند التسجيل.
      </p>

      <div className="space-y-2">
        {documents.map((document) => {
          const status = STATUS_AR[document.status];
          const draft = drafts[document.field] ?? { value: "", url: "" };
          return (
            <div key={document.field} className="rounded-2xl bg-white p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold">{document.labelAr}</p>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${status.className}`}>{status.label}</span>
              </div>

              {document.status === "REJECTED" && document.note ? (
                <p className="mt-2 rounded-xl bg-danger/10 p-2 text-[11px] text-danger">سبب الرفض: {document.note}</p>
              ) : null}

              {document.status === "APPROVED" ? (
                <p className="mt-1 text-[11px] text-ink-500">
                  {document.value ?? document.documentUrl ?? (document.hasFile ? "ملف مرفوع" : "تم القبول")}
                  {document.hasFile ? (
                    <>
                      {" · ملف "}
                      <Ltr>{document.fileName ?? "ملف مرفوع"}</Ltr>{" "}
                      {formatFileSize(document.fileSizeBytes ?? 0)}
                    </>
                  ) : null}
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {document.hasFile ? (
                    <p className="rounded-xl bg-success/10 px-2 py-1 text-[11px] text-success">
                      ملف مرفوع بالفعل:{" "}
                      <Ltr className="font-bold">{document.fileName ?? "بدون اسم"}</Ltr>
                      {" · "}
                      {document.fileMime === "application/pdf" ? "PDF" : "صورة"}
                      {" · "}
                      {formatFileSize(document.fileSizeBytes ?? 0)}
                    </p>
                  ) : null}
                  <input
                    value={draft.value}
                    onChange={(event) =>
                      setDrafts({ ...drafts, [document.field]: { ...draft, value: event.target.value } })
                    }
                    placeholder="الرقم أو التفاصيل"
                    className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
                  />
                  <input
                    value={draft.url}
                    onChange={(event) =>
                      setDrafts({ ...drafts, [document.field]: { ...draft, url: event.target.value } })
                    }
                    placeholder="رابط الصورة أو الملف"
                    className="w-full rounded-xl bg-ink-100 px-3 py-2 text-sm"
                  />
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-ink-600">أو ارفع الملف (PDF أو صورة، حتى {MAX_UPLOAD_MB} ميجابايت)</span>
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      disabled={busy === document.field}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void upload(document.field, file);
                      }}
                      className="w-full rounded-xl bg-ink-100 px-3 py-2 text-[11px] file:mr-2 file:rounded-lg file:border-0 file:bg-brand-600 file:px-2 file:py-1 file:text-ink-900"
                    />
                  </label>
                  <button
                    disabled={busy === document.field || (draft.value === "" && draft.url === "")}
                    onClick={() => submit(document.field)}
                    className="w-full rounded-xl bg-brand-600 py-2 text-xs font-bold text-ink-900 disabled:opacity-50"
                  >
                    {document.status === "PENDING" ? "تحديث الإرسال" : "إرسال للمراجعة"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error ? <p className="mt-3 text-xs font-bold text-danger">{error}</p> : null}
    </Shell>
  );
}
