import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES } from "@gari-go/shared";

export { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES };

/**
 * Seller document uploads.
 *
 * The bytes live on disk under the uploads directory, which is the directory
 * the backup script already archives, and the database keeps only where the
 * file is and what it is. Nothing about a document is stored in a column. The
 * limits themselves come from the shared package, so the number the seller
 * reads is the number the server enforces.
 */

/**
 * Where files live. Outside every web root on purpose: nothing under here is
 * reachable by URL, so a seller's national ID cannot be fetched by whoever
 * learns the path. Reads go through the guarded endpoints, which decide whether
 * the caller is the seller who submitted it or a reviewer.
 */
export function uploadsRoot(): string {
  // dist/common -> dist -> api -> services -> repository root
  return resolve(process.env.UPLOADS_DIR ?? join(__dirname, "..", "..", "..", "..", "var", "uploads"));
}

/** Seller documents: private, guarded endpoint only. */
export function documentsRoot(): string {
  return join(uploadsRoot(), "documents");
}

/** Product photos: public catalogue images, served by their own route. */
export function photosRoot(): string {
  return join(uploadsRoot(), "photos");
}

export function assertUploadType(contentType: string | undefined): { mime: string; ext: string } {
  const mime = String(contentType ?? "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_UPLOAD_TYPES[mime];
  if (!ext) {
    throw new BadRequestException(
      `that file type is not accepted (${mime || "none"}); send a PDF, a JPEG or a PNG`,
    );
  }
  return { mime, ext };
}

/**
 * Reads the request body, refusing the moment it passes the limit instead of
 * buffering it first and complaining afterwards.
 */
export async function readBodyWithLimit(stream: NodeJS.ReadableStream, maxBytes = MAX_UPLOAD_BYTES): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buffer.byteLength;
    if (total > maxBytes) {
      throw new PayloadTooLargeException(`the file is larger than ${Math.round(maxBytes / (1024 * 1024))} MB`);
    }
    chunks.push(buffer);
  }
  if (total === 0) throw new BadRequestException("the file is empty");
  return Buffer.concat(chunks);
}

/** Writes a file under `<uploads>/<area>/<owner>/<uuid><ext>` and returns the relative path. */
export async function storeUpload(area: string, ownerId: string, ext: string, bytes: Buffer): Promise<string> {
  const dir = join(documentsRoot(), area, ownerId);
  mkdirSync(dir, { recursive: true });
  const name = `${randomUUID()}${ext}`;
  await writeFile(join(dir, name), bytes);
  return join(area, ownerId, name);
}

/** Resolves a stored document path, refusing anything that escapes the documents root. */
export function resolveUpload(relativePath: string): string | null {
  const root = documentsRoot();
  const full = normalize(join(root, relativePath));
  if (!full.startsWith(root + "/")) return null;
  if (!existsSync(full)) return null;
  return full;
}

export function openUpload(fullPath: string) {
  return createReadStream(fullPath);
}

/**
 * The seller's own file name, as sent in x-file-name (URI-encoded so a header
 * never has to carry non-ASCII). Only the last path segment is kept, and it is
 * never used to build the stored path.
 */
export function safeOriginalName(header: string | string[] | undefined): string | null {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const base = decoded.split(/[\\/]/).pop()?.trim() ?? "";
  if (!base) return null;
  return base.slice(0, 200);
}

export function extensionOf(path: string): string {
  return extname(path);
}
