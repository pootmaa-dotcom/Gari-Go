import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentMerchant, type MerchantContext } from "../../common/merchant.decorator";
import { MerchantContextGuard, RolesGuard } from "../../common/guards";
import { Roles } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { requireEnum, requireInt, requireMinor, requireString } from "../../common/validation";
import { PrismaService } from "../../common/prisma.service";
import { PricingService } from "./pricing.service";

const FEE_KINDS = ["PLATFORM_COMMISSION", "SERVICE_FEE", "PAYMENT_FEE", "DELIVERY", "TAX"] as const;
const BORNE_BY = ["CUSTOMER", "SELLER", "SPLIT"] as const;
const APPLIES_TO = ["GOODS", "GOODS_PLUS_DELIVERY"] as const;
const SELLER_TYPES = ["BUSINESS", "INDIVIDUAL"] as const;

/** The seller's own preview, before anything is published. */
@Controller("merchant")
@UseGuards(MerchantContextGuard, RolesGuard)
@Roles("MERCHANT_USER", "ADMIN")
export class SellerPricingController {
  constructor(private readonly pricing: PricingService) {}

  @Get("pricing-preview")
  preview(
    @CurrentMerchant() ctx: MerchantContext,
    @Query("itemsSubtotalMinor") subtotal?: string,
    @Query("deliveryFeeMinor") delivery?: string,
    @Query("categoryId") categoryId?: string,
    @Query("paymentMethod") paymentMethod?: string,
  ) {
    return this.pricing.preview({
      merchantId: ctx.merchantId,
      itemsSubtotalMinor: Number(requireMinor(subtotal ?? 0, "itemsSubtotalMinor")),
      deliveryFeeMinor: Number(requireMinor(delivery ?? 0, "deliveryFeeMinor")),
      categoryId: categoryId && categoryId.length > 0 ? categoryId : null,
      paymentMethod: requireEnum(paymentMethod ?? "CASH_ON_DELIVERY", "paymentMethod", [
        "CASH_ON_DELIVERY",
        "KASHIER_CARD",
      ] as const),
    });
  }
}

/** The owner's rate sheet. Nothing here is pre-filled. */
@Controller("admin/fee-rules")
@UseGuards(PermissionsGuard)
export class AdminFeeRuleController {
  constructor(private readonly pricing: PricingService, private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission("FINANCE_VIEW")
  async list() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.feeRule.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "desc" }] }),
    );
    const configured = new Set(rows.filter((r) => r.isEnabled).map((r) => r.kind));
    return {
      kinds: FEE_KINDS.map((kind) => ({
        kind,
        configured: configured.has(kind),
        rules: rows
          .filter((r) => r.kind === kind)
          .map((r) => ({
            id: r.id,
            labelAr: r.labelAr,
            rateBps: r.rateBps,
            fixedMinor: r.fixedMinor === null ? null : Number(r.fixedMinor),
            borneBy: r.borneBy,
            appliesTo: r.appliesTo,
            sellerType: r.sellerType,
            categoryId: r.categoryId,
            isEnabled: r.isEnabled,
            effectiveFrom: r.effectiveFrom.toISOString(),
            effectiveTo: r.effectiveTo?.toISOString() ?? null,
          })),
      })),
    };
  }

  @Post()
  @RequirePermission("SETTLEMENTS_MANAGE")
  async create(@Body() body: Record<string, unknown>) {
    const created = await this.prisma.runAsPlatform((tx) =>
      tx.feeRule.create({
        data: {
          kind: requireEnum(body.kind, "kind", FEE_KINDS),
          labelAr: requireString(body.labelAr, "labelAr", { max: 120 }),
          rateBps: body.rateBps === undefined || body.rateBps === null ? null : requireInt(body.rateBps, "rateBps", { min: 0, max: 10000 }),
          fixedMinor: body.fixedMinor === undefined || body.fixedMinor === null ? null : BigInt(requireMinor(body.fixedMinor, "fixedMinor")),
          borneBy: requireEnum(body.borneBy ?? "SELLER", "borneBy", BORNE_BY),
          customerShareBps: body.customerShareBps === undefined || body.customerShareBps === null ? null : requireInt(body.customerShareBps, "customerShareBps", { min: 0, max: 10000 }),
          appliesTo: requireEnum(body.appliesTo ?? "GOODS", "appliesTo", APPLIES_TO),
          sellerType: body.sellerType === undefined || body.sellerType === null ? null : requireEnum(body.sellerType, "sellerType", SELLER_TYPES),
          categoryId: (body.categoryId as string | null) ?? null,
          isEnabled: body.isEnabled === true,
          notesAr: (body.notesAr as string | null) ?? null,
        },
      }),
    );
    return { id: created.id, kind: created.kind, isEnabled: created.isEnabled };
  }

  @Patch(":id")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async update(@Param("id") id: string, @Body() body: Record<string, unknown>) {
    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.feeRule.update({
        where: { id },
        data: {
          ...(body.isEnabled === undefined ? {} : { isEnabled: body.isEnabled === true }),
          ...(body.rateBps === undefined ? {} : { rateBps: body.rateBps === null ? null : requireInt(body.rateBps, "rateBps", { min: 0, max: 10000 }) }),
        },
      }),
    );
    return { id: updated.id, isEnabled: updated.isEnabled };
  }
}
