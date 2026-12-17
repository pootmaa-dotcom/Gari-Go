import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient, Prisma } from "@prisma/client";

/**
 * Prisma access with tenant scoping baked in.
 *
 * The database enforces row level security (see the tenant_isolation
 * migration). Every query therefore has to run inside a transaction that
 * declares who is asking:
 *
 *   runAsPlatform(tx => ...)          admin console, public catalog
 *   runAsMerchant(id, tx => ...)      merchant console, scoped to one seller
 *
 * A query outside those wrappers returns nothing at all. That is deliberate:
 * forgetting the tenant fails closed instead of leaking another seller's data.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log("database connected");
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async runAsPlatform<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL app.current_merchant = 'platform'`);
      return fn(tx);
    });
  }

  async runAsCustomer<T>(customerId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    if (!customerId) throw new Error("runAsCustomer requires a customer id");
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_customer', ${customerId}, true)`;
      return fn(tx);
    });
  }

  async runAsMerchant<T>(merchantId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    if (!merchantId) throw new Error("runAsMerchant requires a merchant id");
    return this.$transaction(async (tx) => {
      // Parameterised: never interpolate an id into SQL text.
      await tx.$executeRaw`SELECT set_config('app.current_merchant', ${merchantId}, true)`;
      return fn(tx);
    });
  }
}
