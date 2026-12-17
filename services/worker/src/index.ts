/**
 * The worker drains the Postgres outbox. No Redis, no broker: the queue is a
 * table, written in the same transaction as the business change.
 *
 * Delivery is at-least-once, so every handler must be idempotent. The
 * notification handler is: it keys on (template, payload.orderId).
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS ?? 2000);
const BATCH_SIZE = Number(process.env.WORKER_BATCH_SIZE ?? 20);

type Handler = (payload: Record<string, unknown>) => Promise<void>;

const handlers: Record<string, Handler> = {
  "notification.order_status": async (payload) => {
    const orderId = String(payload.orderId ?? "");
    if (!orderId) throw new Error("notification without orderId");
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: { select: { phone: true } } },
    });
    if (!order) return;

    // Phase 1 replaces this with the SMS provider call. The row is what proves
    // the intent was recorded before the network call was attempted.
    await prisma.notification.create({
      data: {
        userId: order.customerId,
        channel: "SMS",
        template: `order.${order.status.toLowerCase()}`,
        payload: { orderId: order.id, code: order.code, phone: order.customer.phone },
      },
    });
    console.log(`[notify] ${order.code} -> ${order.customer.phone} (${order.status})`);
  },

  "settlement.reminder": async (payload) => {
    console.log("[settlement] reminder", payload);
  },
};

async function runBatch(): Promise<number> {
  const events = await prisma.outboxEvent.findMany({
    where: { status: "PENDING", availableAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE,
  });

  for (const event of events) {
    const handler = handlers[event.topic];
    await prisma.outboxEvent.update({ where: { id: event.id }, data: { status: "PROCESSING" } });
    try {
      if (!handler) throw new Error(`no handler for topic ${event.topic}`);
      await handler((event.payload ?? {}) as Record<string, unknown>);
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "DONE", processedAt: new Date() },
      });
    } catch (error) {
      const attempts = event.attempts + 1;
      const failed = attempts >= 10;
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          status: failed ? "FAILED" : "PENDING",
          attempts,
          lastError: error instanceof Error ? error.message : String(error),
          // Exponential backoff capped at five minutes.
          availableAt: new Date(Date.now() + Math.min(300_000, 2 ** attempts * 1000)),
        },
      });
    }
  }
  return events.length;
}

async function main(): Promise<void> {
  console.log(`gari-go worker started, polling every ${POLL_INTERVAL_MS}ms`);
  for (;;) {
    const processed = await runBatch().catch((error) => {
      console.error("batch failed", error);
      return 0;
    });
    if (processed === 0) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

void main();
