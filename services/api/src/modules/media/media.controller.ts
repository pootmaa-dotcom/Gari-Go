import { Controller, Get, NotFoundException, Param, Res } from "@nestjs/common";
import { createReadStream, existsSync } from "node:fs";
import { join } from "node:path";
import { Public } from "../../common/context";
import { photosRoot } from "../../common/uploads";

type RawResponse = { setHeader(name: string, value: string): void };

const SAFE_NAME = /^[A-Za-z0-9-]+\.(png|jpe?g|webp)$/;
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/**
 * Catalogue images, and only catalogue images.
 *
 * They are public by nature - a product photo is on the storefront - so they
 * get one narrow public route with a file-name pattern that cannot express a
 * path. Seller documents are deliberately not here: they are read through the
 * guarded endpoint that checks who is asking.
 */
@Controller("media")
export class MediaController {
  @Public()
  @Get("products/:file")
  productPhoto(@Param("file") file: string, @Res() res: RawResponse) {
    if (!SAFE_NAME.test(file)) throw new NotFoundException("no such image");
    const full = join(photosRoot(), file);
    if (!existsSync(full)) throw new NotFoundException("no such image");
    const ext = file.split(".").pop() ?? "";
    res.setHeader("content-type", TYPES[ext] ?? "application/octet-stream");
    res.setHeader("cache-control", "public, max-age=86400");
    createReadStream(full).pipe(res as unknown as NodeJS.WritableStream);
  }
}
