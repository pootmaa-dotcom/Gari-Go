import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type LedgerAccount } from "@prisma/client";
import {
  assertBalanced,
  postCodDelivery,
  postRefund,
  postSettlementPaid,
  refundShares,
  type JournalEntryInput,
  type LedgerAccountType,
} from "@gari-go/shared";
import { PrismaService } from "../../common/prisma.service";
import { iso, money } from "../../common/serialize";

type Tx = Prisma.TransactionClient;

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Accounts are created lazily and addressed by a stable key. */
  private async account(tx: Tx, type: LedgerAccountType, merchantId?: string | null): Promise<LedgerAccount> {
    const key = `${type}:${merchantId ?? "platform"}:EGP`;
    const existing = await tx.ledgerAccount.findUnique({ where: { key } });
    if (existing) return existing;
    return tx.ledgerAccount.create({
      data: { key, type, merchantId: merchantId ?? null, currency: "EGP" },
    });
  }

  /**
   * Writes one balanced journal entry. The unique index on
   * (sourceType, sourceId, kind) makes this idempotent: replaying the same
   * business event returns the existing entry instead of double posting.
   */
  async post(tx: Tx, entry: JournalEntryInput): Promise<{ created: boolean; id: string }> {
    assertBalanced(entry.lines);

    const existing = await tx.journalEntry.findUnique({
      where: {
        sourceType_sourceId_kind: {
          sourceType: entry.sourceType,
          sourceId: entry.sourceId,
          kind: entry.kind,
        },
      },
    });
    if (existing) return { created: false, id: existing.id };

    // Every line of an entry belongs to the tenant the entry is about, even
    // when it touches a shared platform account. The account still resolves to
    // the shared row; the line records who the transaction was for.
    const tenantId = entry.lines.find((l) => l.merchantId)?.merchantId ?? null;

    const journal = await tx.journalEntry.create({
      data: {
        kind: entry.kind,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        merchantId: tenantId,
        memo: entry.memo,
        occurredAt: entry.occurredAt,
      },
    });

    for (const line of entry.lines) {
      const account = await this.account(tx, line.accountType, line.merchantId ?? null);
      await tx.ledgerLine.create({
        data: {
          journalEntryId: journal.id,
          accountId: account.id,
          merchantId: line.merchantId ?? tenantId,
          direction: line.direction,
          amountMinor: line.amountMinor,
          currency: "EGP",
        },
      });
    }
    return { created: true, id: journal.id };
  }

  /**
   * Called when a cash-on-delivery order is marked delivered: the courier has
   * the cash, the merchant is owed its net, the platform books its commission.
   */
  async recordCodDelivery(tx: Tx, order: {
    id: string;
    merchantId: string;
    totalMinor: bigint;
    merchantNetMinor: bigint;
    commissionMinor: bigint;
    deliveryFeeMinor: bigint;
    itemsSubtotalMinor: bigint;
    deliveredAt: Date | null;
  }): Promise<void> {
    const entry = postCodDelivery({
      merchantId: order.merchantId,
      orderId: order.id,
      customerTotalMinor: Number(order.totalMinor),
      merchantNetMinor: Number(order.merchantNetMinor),
      commissionMinor: Number(order.commissionMinor),
      deliveryFeeMinor: Number(order.deliveryFeeMinor),
      occurredAt: order.deliveredAt ?? new Date(),
    });
    const result = await this.post(tx, entry);
    if (!result.created) return;

    await tx.merchantBalance.upsert({
      where: { merchantId_currency: { merchantId: order.merchantId, currency: "EGP" } },
      create: {
        merchantId: order.merchantId,
        availableMinor: order.merchantNetMinor,
        lifetimeGrossMinor: order.itemsSubtotalMinor,
        lifetimeCommissionMinor: order.commissionMinor,
        lastEntryAt: order.deliveredAt ?? new Date(),
      },
      update: {
        availableMinor: { increment: order.merchantNetMinor },
        lifetimeGrossMinor: { increment: order.itemsSubtotalMinor },
        lifetimeCommissionMinor: { increment: order.commissionMinor },
        lastEntryAt: order.deliveredAt ?? new Date(),
      },
    });
  }

  /**
   * Refund a delivered order, fully or partly. Priced from the order's own
   * snapshot, posted as its own reversing entry, and it may push the merchant's
   * balance negative: that is the honest record when the money has already been
   * settled, and the next settlement absorbs it.
   */
  async refund(input: {
    orderId: string;
    amountMinor: number;
    reason?: string | null;
    issuedBy?: string | null;
    issuedByEmail?: string | null;
  }) {
    const order = await this.prisma.runAsPlatform((tx) =>
      tx.order.findUnique({ where: { id: input.orderId }, include: { refunds: true } }),
    );
    if (!order) throw new NotFoundException("order not found");
    if (order.status !== "DELIVERED") {
      throw new BadRequestException("only a delivered order can be refunded; nothing was collected before that");
    }
    const already = order.refunds.reduce((sum, refund) => sum + refund.amountMinor, 0n);
    const collected = order.totalMinor;
    const remaining = collected - already;
    if (remaining <= 0n) throw new BadRequestException("this order has already been refunded in full");
    const amount = BigInt(input.amountMinor);
    if (amount <= 0n) throw new BadRequestException("a refund must be a positive amount");
    if (amount > remaining) {
      throw new BadRequestException(`refund exceeds what is left to refund: ${remaining}`);
    }

    const shares = refundShares({
      refundMinor: Number(amount),
      orderTotalMinor: Number(order.totalMinor),
      merchantNetMinor: Number(order.merchantNetMinor),
      commissionMinor: Number(order.commissionMinor),
      deliveryFeeMinor: Number(order.deliveryFeeMinor),
    });

    const refund = await this.prisma.runAsPlatform(async (tx) => {
      const created = await tx.refund.create({
        data: {
          orderId: order.id,
          merchantId: order.merchantId,
          amountMinor: amount,
          merchantShareMinor: BigInt(shares.merchantShareMinor),
          commissionShareMinor: BigInt(shares.commissionShareMinor),
          deliveryShareMinor: BigInt(shares.deliveryShareMinor),
          reason: input.reason ?? null,
          issuedBy: input.issuedBy ?? null,
          issuedByEmail: input.issuedByEmail ?? null,
        },
      });

      const entry = postRefund({
        merchantId: order.merchantId,
        orderId: order.id,
        refundId: created.id,
        merchantShareMinor: shares.merchantShareMinor,
        commissionShareMinor: shares.commissionShareMinor,
        deliveryShareMinor: shares.deliveryShareMinor,
        occurredAt: created.occurredAt,
      });
      await this.post(tx, entry);

      await tx.merchantBalance.updateMany({
        where: { merchantId: order.merchantId, currency: "EGP" },
        data: { availableMinor: { decrement: BigInt(shares.merchantShareMinor) } },
      });

      const refundedTotal = already + amount;
      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: refundedTotal >= collected ? "REFUNDED" : "PARTIALLY_REFUNDED",
        },
      });

      return created;
    });

    return {
      id: refund.id,
      orderId: order.id,
      amountMinor: Number(refund.amountMinor),
      merchantShareMinor: Number(refund.merchantShareMinor),
      commissionShareMinor: Number(refund.commissionShareMinor),
      deliveryShareMinor: Number(refund.deliveryShareMinor),
      refundedTotalMinor: Number(already + amount),
      remainingMinor: Number(remaining - amount),
    };
  }

  async balance(merchantId: string) {
    const balance = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.merchantBalance.findUnique({ where: { merchantId_currency: { merchantId, currency: "EGP" } } }),
    );
    return {
      merchantId,
      currency: "EGP",
      availableMinor: money(balance?.availableMinor ?? 0n),
      pendingMinor: money(balance?.pendingMinor ?? 0n),
      lifetimeGrossMinor: money(balance?.lifetimeGrossMinor ?? 0n),
      lifetimeCommissionMinor: money(balance?.lifetimeCommissionMinor ?? 0n),
      lifetimeSettledMinor: money(balance?.lifetimeSettledMinor ?? 0n),
      lastEntryAt: iso(balance?.lastEntryAt ?? null),
    };
  }

  /**
   * Replay the merchant's ledger from zero and compare with the stored balance.
   * This is the test the finance design promises: if the two disagree, some
   * code changed a balance without posting an entry.
   */
  async replay(merchantId: string) {
    const [lines, balance] = await Promise.all([
      this.prisma.runAsPlatform((tx) =>
        tx.ledgerLine.findMany({
          where: { merchantId },
          include: { account: { select: { type: true } } },
        }),
      ),
      this.prisma.runAsPlatform((tx) =>
        tx.merchantBalance.findUnique({ where: { merchantId_currency: { merchantId, currency: "EGP" } } }),
      ),
    ]);

    const totals: Record<string, number> = {};
    for (const line of lines) {
      const signed = line.direction === "CREDIT" ? Number(line.amountMinor) : -Number(line.amountMinor);
      totals[line.account.type] = (totals[line.account.type] ?? 0) + signed;
    }
    const payable = totals.MERCHANT_PAYABLE ?? 0;
    const stored = Number(balance?.availableMinor ?? 0n);
    return {
      merchantId,
      lineCount: lines.length,
      replayedPayableMinor: payable,
      storedAvailableMinor: stored,
      matches: payable === stored,
    };
  }

  async ledger(merchantId: string, limit = 50) {
    const lines = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.ledgerLine.findMany({
        where: { merchantId },
        orderBy: { createdAt: "desc" },
        take: Math.min(Math.max(limit, 1), 200),
        include: { journalEntry: true, account: { select: { type: true, key: true } } },
      }),
    );
    return lines.map((l) => ({
      id: l.id,
      journalEntryId: l.journalEntryId,
      kind: l.journalEntry.kind,
      memo: l.journalEntry.memo,
      accountType: l.account.type,
      direction: l.direction,
      amountMinor: money(l.amountMinor),
      occurredAt: iso(l.journalEntry.occurredAt),
    }));
  }

  /**
   * What the merchant earned in a period, from delivered orders that have not
   * already been settled. Settlements are computed from the ledger's source of
   * truth (the orders), and the lines record exactly which orders were paid.
   */
  async settlementPreview(merchantId: string, periodStart: Date, periodEnd: Date) {
    const orders = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.order.findMany({
        where: {
          merchantId,
          status: "DELIVERED",
          deliveredAt: { gte: periodStart, lt: periodEnd },
          settlementLines: { none: {} },
        },
        orderBy: { deliveredAt: "asc" },
      }),
    );

    const gross = orders.reduce((acc, o) => acc + o.merchantNetMinor, 0n);
    const commission = orders.reduce((acc, o) => acc + o.commissionMinor, 0n);
    return {
      merchantId,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      orderCount: orders.length,
      grossMinor: money(gross),
      commissionMinor: money(commission),
      adjustmentsMinor: 0,
      netMinor: money(gross),
      orders: orders.map((o) => ({ id: o.id, code: o.code, netMinor: money(o.merchantNetMinor) })),
    };
  }

  async createSettlement(merchantId: string, periodStart: Date, periodEnd: Date, actorId: string) {
    if (periodEnd <= periodStart) throw new BadRequestException("periodEnd must be after periodStart");
    const preview = await this.settlementPreview(merchantId, periodStart, periodEnd);
    if (preview.orderCount === 0) throw new BadRequestException("nothing to settle in this period");

    const settlement = await this.prisma.runAsMerchant(merchantId, async (tx) => {
      const code = `ST-${periodStart.toISOString().slice(0, 10)}-${merchantId.slice(-6)}`;
      const created = await tx.settlement.create({
        data: {
          code,
          merchantId,
          periodStart,
          periodEnd,
          grossMinor: BigInt(preview.grossMinor),
          commissionMinor: BigInt(preview.commissionMinor),
          netMinor: BigInt(preview.netMinor),
          orderCount: preview.orderCount,
          status: "PENDING_APPROVAL",
          lines: {
            create: preview.orders.map((o) => ({
              orderId: o.id,
              description: `Order ${o.code}`,
              amountMinor: BigInt(o.netMinor),
            })),
          },
        },
      });
      await tx.merchantBalance.update({
        where: { merchantId_currency: { merchantId, currency: "EGP" } },
        data: { pendingMinor: { increment: BigInt(preview.netMinor) } },
      });
      return created;
    });

    void actorId;
    return {
      id: settlement.id,
      code: settlement.code,
      status: settlement.status,
      netMinor: money(settlement.netMinor),
      orderCount: settlement.orderCount,
    };
  }

  /**
   * Approval is its own step, with its own actor. Nothing is paid out of a
   * settlement the owner has not approved, and the approval is in the audit
   * trail with the person who gave it.
   */
  async approveSettlement(settlementId: string, actorId: string) {
    const settlement = await this.prisma.runAsPlatform((tx) =>
      tx.settlement.findUnique({ where: { id: settlementId } }),
    );
    if (!settlement) throw new NotFoundException("settlement not found");
    if (settlement.status !== "PENDING_APPROVAL") {
      throw new ConflictException(`settlement is ${settlement.status}, not waiting for approval`);
    }
    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.settlement.update({
        where: { id: settlementId },
        data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
      }),
    );
    return { id: updated.id, status: updated.status, netMinor: money(updated.netMinor) };
  }

  async markSettlementPaid(settlementId: string, actorId: string, payoutReference?: string | null) {
    const settlement = await this.prisma.runAsPlatform((tx) =>
      tx.settlement.findUnique({ where: { id: settlementId } }),
    );
    if (!settlement) throw new NotFoundException("settlement not found");
    // Approval comes first, always: a payout cannot skip the step that records
    // who approved it.
    if (settlement.status !== "APPROVED") {
      throw new ConflictException(`settlement is ${settlement.status}; it must be approved before it is paid`);
    }

    await this.prisma.runAsMerchant(settlement.merchantId, async (tx) => {
      const entry = postSettlementPaid({
        merchantId: settlement.merchantId,
        settlementId: settlement.id,
        amountMinor: Number(settlement.netMinor),
        occurredAt: new Date(),
      });
      await this.post(tx, entry);
      await tx.settlement.update({
        where: { id: settlement.id },
        data: {
          status: "PAID",
          paidAt: new Date(),
          approvedById: settlement.approvedById ?? actorId,
          payoutReference: payoutReference ?? null,
        },
      });
      await tx.merchantBalance.update({
        where: { merchantId_currency: { merchantId: settlement.merchantId, currency: "EGP" } },
        data: {
          availableMinor: { decrement: settlement.netMinor },
          pendingMinor: { decrement: settlement.netMinor },
          lifetimeSettledMinor: { increment: settlement.netMinor },
        },
      });
    });

    return { id: settlement.id, status: "PAID" };
  }

  /** Integrity check: the ledger must balance across the whole platform. */
  async integrity() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.$queryRaw<Array<{ direction: string; total: bigint }>>`
        SELECT direction::text AS direction, COALESCE(SUM("amountMinor"), 0) AS total
        FROM ledger_lines
        GROUP BY direction
      `,
    );
    // SUM() comes back as numeric, so normalise before comparing.
    const debit = money(rows.find((r) => r.direction === "DEBIT")?.total ?? 0);
    const credit = money(rows.find((r) => r.direction === "CREDIT")?.total ?? 0);
    return { debitMinor: debit, creditMinor: credit, balanced: debit === credit };
  }
}
