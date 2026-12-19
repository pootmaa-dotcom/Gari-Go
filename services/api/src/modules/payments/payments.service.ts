import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { eventFingerprint, extractMerchantOrderId, mapKashierStatus, verifySignature } from "@gari-go/shared/server";
import { canMovePayment, type PaymentState } from "@gari-go/shared";
import { PrismaService } from "../../common/prisma.service";

export interface WebhookResult {
  status: "processed" | "duplicate" | "ignored";
  reason?: string;
  orderId?: string;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Inbound Kashier callback. Order of checks matters:
   *  1. the gateway must be configured at all (fail closed)
   *  2. the signature must verify, in constant time
   *  3. the payload must be recent (replay window)
   *  4. the event must be new (unique fingerprint = retry and replay guard)
   *  5. only then is any state changed, once.
   */
  async handleKashier(payload: Record<string, unknown>, sourceIp?: string): Promise<WebhookResult> {
    const mode = process.env.KASHIER_MODE ?? "disabled";
    const secret = process.env.KASHIER_WEBHOOK_SECRET ?? "";
    if (mode === "disabled" || secret.length === 0) {
      throw new ServiceUnavailableException("payment gateway is not configured on this deployment");
    }

    const scalar: Record<string, string> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (value === null || value === undefined) continue;
      if (typeof value === "object") throw new BadRequestException(`unexpected nested field ${key}`);
      scalar[key] = String(value);
    }

    const verification = verifySignature(scalar, secret, {
      maxSkewSeconds: Number(process.env.KASHIER_ALLOWED_CLOCK_SKEW_SECONDS ?? 300),
    });

    // Only a VERIFIED delivery may claim the event fingerprint. Otherwise an
    // attacker could POST a garbage-signature copy first and block the genuine
    // callback as a "duplicate". Rejected deliveries are still recorded, under
    // a throwaway fingerprint.
    if (!verification.ok) {
      await this.prisma.runAsPlatform((tx) =>
        tx.paymentWebhookEvent.create({
          data: {
            provider: "KASHIER",
            fingerprint: `rejected:${randomUUID()}`,
            providerEventId: scalar["eventId"] ?? scalar["transactionId"] ?? null,
            signatureValid: false,
            status: "REJECTED",
            payload: scalar as Prisma.InputJsonValue,
            sourceIp: sourceIp ?? null,
            processingError: verification.reason ?? "invalid signature",
            processedAt: new Date(),
          },
        }),
      );
      throw new UnauthorizedException(`signature rejected: ${verification.reason}`);
    }

    const fingerprint = eventFingerprint(scalar);

    // The unique fingerprint is what makes retries and replayed payloads
    // harmless, including under concurrency.
    let eventId: string;
    try {
      const event = await this.prisma.runAsPlatform((tx) =>
        tx.paymentWebhookEvent.create({
          data: {
            provider: "KASHIER",
            fingerprint,
            providerEventId: scalar["eventId"] ?? scalar["transactionId"] ?? null,
            signatureValid: true,
            status: "VERIFIED",
            payload: scalar as Prisma.InputJsonValue,
            sourceIp: sourceIp ?? null,
            processedAt: null,
            processingError: null,
          },
        }),
      );
      eventId = event.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        await this.prisma.runAsPlatform((tx) =>
          tx.paymentWebhookEvent.update({
            where: { fingerprint },
            data: { attemptCount: { increment: 1 }, status: "DUPLICATE" },
          }),
        );
        this.logger.warn(`duplicate webhook delivery ${fingerprint}`);
        return { status: "duplicate" };
      }
      throw error;
    }

    const merchantOrderId = extractMerchantOrderId(scalar);
    if (!merchantOrderId) {
      await this.prisma.runAsPlatform((tx) =>
        tx.paymentWebhookEvent.update({
          where: { id: eventId },
          data: { status: "FAILED", processingError: "no order reference", processedAt: new Date() },
        }),
      );
      throw new BadRequestException("callback has no order reference");
    }

    const order = await this.prisma.runAsPlatform((tx) =>
      tx.order.findFirst({ where: { OR: [{ code: merchantOrderId }, { id: merchantOrderId }] } }),
    );
    if (!order) {
      await this.prisma.runAsPlatform((tx) =>
        tx.paymentWebhookEvent.update({
          where: { id: eventId },
          data: { status: "FAILED", processingError: "order not found", processedAt: new Date() },
        }),
      );
      throw new NotFoundException("order not found for this callback");
    }

    const mapped = mapKashierStatus(scalar["status"] ?? scalar["paymentStatus"]);
    const target: PaymentState =
      mapped === "PAID" ? "PAID" : mapped === "FAILED" ? "FAILED" : mapped === "CANCELLED" ? "CANCELLED" : "PENDING";

    // Money already given back cannot become captured again. A refunded order
    // that receives a late PAID event keeps its refund: the event is stored,
    // marked ignored, and answered with 200 so the gateway does not retry it
    // forever. Nothing about the order or the payment changes.
    const current = (order.paymentStatus ?? "PENDING") as PaymentState;
    if (!canMovePayment(current, target)) {
      await this.prisma.runAsPlatform((tx) =>
        tx.paymentWebhookEvent.update({
          where: { id: eventId },
          data: {
            status: "IGNORED",
            processedAt: new Date(),
            processingError: `order is ${current}; a ${target} event cannot move it`,
          },
        }),
      );
      this.logger.warn(`ignored ${target} event for order ${order.code}: payment is ${current}`);
      return { status: "ignored", reason: `order is ${current}`, orderId: order.id };
    }

    await this.prisma.runAsMerchant(order.merchantId, async (tx) => {
      await tx.payment.updateMany({
        where: { orderId: order.id, provider: "KASHIER" },
        data: {
          providerRef: scalar["transactionId"] ?? null,
          status: target,
          capturedAt: mapped === "PAID" ? new Date() : null,
          failureReason: mapped === "FAILED" ? (scalar["failureReason"] ?? "declined") : null,
          rawStatus: scalar["status"] ?? null,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: target },
      });
      await tx.paymentWebhookEvent.update({
        where: { id: eventId },
        data: { status: "PROCESSED", processedAt: new Date() },
      });
    });

    return { status: "processed", orderId: order.id };
  }
}
