import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

/**
 * Seller document uploads.
 *
 * The bytes live on disk under the uploads directory, which is the directory
 * the backup script already archives, and the database keeps only where the
 * file is and what it is. Nothing about a document is stored in a column.
 */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** What a seller document may be. Anything else is refused before it is read. */
export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

export function uploadsRoot(): string {
  return resolve(process.env.UPLOADS_DIR ?? join(__dirname, "..", "..", "public", "uploads"));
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
  const dir = join(uploadsRoot(), area, ownerId);
  mkdirSync(dir, { recursive: true });
  const name = `${randomUUID()}${ext}`;
  await writeFile(join(dir, name), bytes);
  return join(area, ownerId, name);
}

/** Resolves a stored relative path, refusing anything that escapes the uploads root. */
export function resolveUpload(relativePath: string): string | null {
  const root = uploadsRoot();
  const full = normalize(join(root, relativePath));
  if (!full.startsWith(root + "/")) return null;
  if (!existsSync(full)) return null;
  return full;
}

export function openUpload(fullPath: string) {
  return createReadStream(fullPath);
}

export function extensionOf(path: string): string {
  return extname(path);
}
