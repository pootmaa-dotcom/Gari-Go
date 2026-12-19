import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "node:path";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/error.filter";
import { securityHeaders } from "./common/security-headers";


/**
 * Money is BIGINT piastres in the database. JavaScript's JSON.stringify throws
 * on bigint, so every response converts at the edge. Safe for any amount under
 * 90 trillion EGP.
 */
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function toJSON(this: bigint) {
  return Number(this);
};

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: false });
  // No directory is served statically. Seller documents live outside the web
  // root and are read only through the guarded endpoint; catalogue images have
  // their own public route (see MediaController). A blanket static mount is how
  // a national ID ends up fetchable by anyone who learns its path.
  app.setGlobalPrefix(process.env.API_GLOBAL_PREFIX ?? "api/v1");
  app.use(securityHeaders);
  // Product photos arrive as base64 in a JSON body; everything else stays small.
  app.useBodyParser("json", { limit: "1mb" });
  app.useBodyParser("urlencoded", { limit: "64kb", extended: false });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({
    origin: (process.env.WEB_ORIGIN ?? "http://localhost:3000").split(","),
    credentials: true,
  });
  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port, "0.0.0.0");
  new Logger("bootstrap").log(`Gari Go API listening on http://localhost:${port}/${process.env.API_GLOBAL_PREFIX ?? "api/v1"}`);
}

void bootstrap();
