import { BadRequestException, Injectable } from "@nestjs/common";
import {
  computePriceBreakdown,
  FEE_KINDS,
  FEE_KIND_AR,
  type FeeKind,
  type FeeRuleInput,
  type PaymentMethodKind,
  type SellerType,
} from "@gari-go/shared";
import { PrismaService } from "../../common/prisma.service";

/**
 * Reads fee rules out of the database and hands them to the shared pipeline.
 * The seller preview, the customer invoice and the order snapshot all come
 * through here, so there is exactly one way a price is put together.
 */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every rule that could matter for this merchant, plus its own overrides. */
  async rulesFor(merchantId: string | null): Promise<FeeRuleInput[]> {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.feeRule.findMany({
        where: { OR: [{ merchantId: null }, ...(merchantId ? [{ merchantId }] : [])] },
        orderBy: { createdAt: "asc" },
      }),
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind as FeeKind,
      categoryId: row.categoryId,
      sellerType: row.sellerType as SellerType | null,
      rateBps: row.rateBps,
      fixedMinor: row.fixedMinor === null ? null : Number(row.fixedMinor),
      borneBy: row.borneBy as FeeRuleInput["borneBy"],
      customerShareBps: row.customerShareBps,
      appliesTo: row.appliesTo as FeeRuleInput["appliesTo"],
      isEnabled: row.isEnabled,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo,
      labelAr: row.labelAr,
    }));
  }

  async preview(input: {
    merchantId: string;
    itemsSubtotalMinor: number;
    deliveryFeeMinor: number;
    categoryId: string | null;
    paymentMethod: PaymentMethodKind;
  }) {
    const merchant = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findUnique({ where: { id: input.merchantId }, select: { sellerType: true } }),
    );
    if (!merchant) throw new BadRequestException("merchant not found");
    const rules = await this.rulesFor(input.merchantId);
    const breakdown = computePriceBreakdown({
      itemsSubtotalMinor: input.itemsSubtotalMinor,
      deliveryFeeMinor: input.deliveryFeeMinor,
      sellerType: (merchant.sellerType ?? "BUSINESS") as SellerType,
      categoryId: input.categoryId,
      paymentMethod: input.paymentMethod,
      rules,
    });
    return {
      ...breakdown,
      // the console prints these as "not configured"; it never prints a number
      // for a kind that has no rule
      kinds: FEE_KINDS.map((kind) => ({
        kind,
        labelAr: FEE_KIND_AR[kind],
        configured: !breakdown.unconfigured.includes(kind),
      })),
    };
  }
}
