import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/error.filter";

/**
 * Money is BIGINT piastres in the database. JavaScript's JSON.stringify throws
 * on bigint, so every response converts at the edge. Safe for any amount under
 * 90 trillion EGP.
 */
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function toJSON(this: bigint) {
  return Number(this);
};

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { cors: false });
  app.setGlobalPrefix(process.env.API_GLOBAL_PREFIX ?? "api/v1");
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
