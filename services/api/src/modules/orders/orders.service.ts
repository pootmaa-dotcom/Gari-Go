import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import {
  assertTransition,
  computeOrderTotals,
  computePriceBreakdown,
  type OrderStatus as SharedOrderStatus,
  type SellerType,
} from "@gari-go/shared";
import { cardPaymentsEnabled, cardPaymentsOffReason } from "../../common/payments.config";
import { PrismaService } from "../../common/prisma.service";
import { FinanceService } from "../finance/finance.service";
import { PricingService } from "../pricing/pricing.service";
import { GeoService } from "../geo/geo.service";
import { money, iso } from "../../common/serialize";
import { requireEnum, requireInt, requireString } from "../../common/validation";

export interface CreateOrderInput {
  merchantSlug: unknown;
  addressId: unknown;
  items: unknown;
  paymentMethod: unknown;
  customerNote?: unknown;
  idempotencyKey?: string;
}

interface NormalizedItem {
  productId: string;
  quantity: number;
  notes?: string;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
    private readonly geo: GeoService,
    private readonly pricing: PricingService,
  ) {}

  async create(customerId: string, input: CreateOrderInput) {
    const merchantSlug = requireString(input.merchantSlug, "merchantSlug", { max: 120 });
    const addressId = requireString(input.addressId, "addressId", { max: 40 });
    const paymentMethod = requireEnum(input.paymentMethod ?? "CASH_ON_DELIVERY", "paymentMethod", [
      "CASH_ON_DELIVERY",
      "KASHIER_CARD",
    ] as const);
    if (paymentMethod === "KASHIER_CARD" && !cardPaymentsEnabled()) {
      // Off by default, and refused rather than silently taking an order that
      // nobody can pay for. The flag, not the code, decides.
      throw new BadRequestException(`card payments are not available: ${cardPaymentsOffReason()}`);
    }
    const items = this.normalizeItems(input.items);
    const customerNote =
      input.customerNote === undefined ? undefined : requireString(input.customerNote, "customerNote", { max: 500 });

    // Idempotent retries: the same key returns the same order.
    if (input.idempotencyKey) {
      const existing = await this.prisma.runAsCustomer(customerId, (tx) =>
        tx.order.findFirst({ where: { customerId, idempotencyKey: input.idempotencyKey! } }),
      );
      if (existing) return this.toDto(existing);
    }

    const merchant = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findUnique({ where: { slug: merchantSlug }, include: { branches: { where: { isActive: true } } } }),
    );
    if (!merchant || merchant.status !== "ACTIVE") throw new NotFoundException("merchant not found");
    const branch = merchant.branches[0];
    if (!branch) throw new BadRequestException("merchant has no active branch");

    const address = await this.prisma.runAsCustomer(customerId, (tx) =>
      tx.address.findFirst({ where: { id: addressId, customerId }, include: { adminUnit: true } }),
    );
    if (!address) throw new NotFoundException("address not found");

    const products = await this.prisma.runAsPlatform((tx) =>
      tx.product.findMany({
        where: { id: { in: items.map((i) => i.productId) }, merchantId: merchant.id },
      }),
    );
    const productById = new Map(products.map((p) => [p.id, p]));

    let itemsSubtotal = 0n;
    const lines = items.map((item) => {
      const product = productById.get(item.productId);
      if (!product || !product.isActive || product.status !== "ACTIVE") {
        throw new BadRequestException(`product ${item.productId} is not available`);
      }
      if (product.trackStock && product.stockQty < item.quantity) {
        throw new BadRequestException(`not enough stock for ${product.nameEn}`);
      }
      const lineTotal = product.priceMinor * BigInt(item.quantity);
      itemsSubtotal += lineTotal;
      return {
        productId: product.id,
        nameArSnapshot: product.nameAr,
        nameEnSnapshot: product.nameEn,
        unitPriceMinor: product.priceMinor,
        quantity: item.quantity,
        lineTotalMinor: lineTotal,
        notes: item.notes,
      };
    });

    // Delivery fee comes from the merchant's zone that covers the address.
    // A zone on a city covers every district inside it, so the lookup walks the
    // administrative tree from the address upwards instead of matching one id.
    const deliverable = await this.geo.assertDeliverable(address.adminUnitId);
    if (!deliverable.ok) throw new BadRequestException(deliverable.reason);

    const chain = await this.unitChain(address.adminUnitId);
    const zone = await this.prisma.runAsPlatform((tx) =>
      tx.deliveryZone.findFirst({
        where: { merchantId: merchant.id, isActive: true, adminUnitId: { in: chain } },
        include: { feeRules: { where: { isActive: true }, orderBy: { priority: "desc" } } },
      }),
    );
    const subtotalNumber = Number(itemsSubtotal);
    const rule = zone?.feeRules.find(
      (r) =>
        BigInt(subtotalNumber) >= r.minOrderMinor &&
        (r.maxOrderMinor === null || BigInt(subtotalNumber) <= r.maxOrderMinor),
    );
    if (!zone || !rule) {
      throw new BadRequestException("this merchant does not deliver to that address");
    }

    const totals = computeOrderTotals({
      itemsSubtotalMinor: subtotalNumber,
      deliveryFeeMinor: Number(rule.feeMinor),
      customerDiscountMinor: 0,
      merchantDiscountMinor: 0,
    });

    // One pipeline decides the money: the same function the seller preview and
    // the customer invoice use. A fee kind with no configured rule contributes
    // no line, so an unconfigured platform charges nothing and the order still
    // goes through - it is never blocked and never charged a guessed rate.
    const sellerType = (merchant.sellerType ?? "BUSINESS") as SellerType;
    const rules = await this.pricing.rulesFor(merchant.id);
    const breakdown = computePriceBreakdown({
      itemsSubtotalMinor: totals.itemsSubtotalMinor,
      deliveryFeeMinor: totals.deliveryFeeMinor,
      sellerType,
      categoryId: null,
      paymentMethod,
      rules,
    });
    const commissionLine = breakdown.lines.find((line) => line.kind === "PLATFORM_COMMISSION");
    const commissionRateBps = commissionLine
      ? (rules.find((rule) => rule.id === commissionLine.ruleId)?.rateBps ?? 0)
      : 0;

    const codeSeq = await this.prisma.runAsPlatform((tx) =>
      tx.$queryRaw<Array<{ nextval: bigint }>>`SELECT nextval('order_code_seq') AS nextval`,
    );
    const code = `GG-${new Date().getFullYear()}-${String(codeSeq[0]?.nextval ?? 0n).padStart(6, "0")}`;

    const order = await this.prisma.runAsMerchant(merchant.id, async (tx) => {
      const created = await tx.order.create({
        data: {
          code,
          customerId,
          merchantId: merchant.id,
          branchId: branch.id,
          addressId: address.id,
          zoneId: zone.id,
          status: "AWAITING_MERCHANT",
          paymentMethod,
          paymentStatus: "PENDING",
          itemsSubtotalMinor: BigInt(totals.itemsSubtotalMinor),
          deliveryFeeMinor: BigInt(totals.deliveryFeeMinor),
          discountMinor: BigInt(totals.discountMinor),
          totalMinor: BigInt(breakdown.customerTotalMinor),
          commissionRateBps,
          commissionMinor: BigInt(commissionLine?.amountMinor ?? 0),
          merchantNetMinor: BigInt(breakdown.sellerNetMinor),
          sellerTypeAtOrder: sellerType,
          pricingSnapshot: {
            ...breakdown,
            sellerType,
            categoryId: null,
            paymentMethod,
            pricedAt: new Date().toISOString(),
            ruleIds: breakdown.lines.map((line) => line.ruleId),
          } as never,
          customerNote: customerNote ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          items: { create: lines },
          statusEvents: {
            create: { toStatus: "AWAITING_MERCHANT", actorType: "CUSTOMER", actorId: customerId },
          },
          payments: {
            create: {
              provider: paymentMethod === "CASH_ON_DELIVERY" ? "COD" : "KASHIER",
              method: paymentMethod,
              status: "PENDING",
              amountMinor: BigInt(totals.customerTotalMinor),
            },
          },
          delivery: { create: { status: "UNASSIGNED" } },
        },
      });

      for (const line of lines) {
        const product = productById.get(line.productId)!;
        if (product.trackStock) {
          await tx.product.update({
            where: { id: product.id },
            data: { stockQty: { decrement: line.quantity } },
          });
          await tx.stockMovement.create({
            data: {
              merchantId: merchant.id,
              productId: product.id,
              delta: -line.quantity,
              reason: "ORDER_PLACED",
              refType: "order",
              refId: created.id,
            },
          });
        }
      }
      return created;
    });

    return this.toDto(order);
  }

  async forCustomer(customerId: string, orderId: string) {
    // The order is read in customer scope; the merchant's name is public data
    // read separately, because the merchants table is not visible to a customer
    // session (row level security would refuse the join).
    const order = await this.prisma.runAsCustomer(customerId, (tx) =>
      tx.order.findFirst({
        where: { id: orderId, customerId },
        include: { items: true, statusEvents: { orderBy: { createdAt: "asc" } } },
      }),
    );
    if (!order) throw new NotFoundException("order not found");

    const merchant = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findUnique({ where: { id: order.merchantId }, select: { nameAr: true, nameEn: true } }),
    );

    // The driver's name and phone appear only once someone is assigned: the
    // customer needs to know who is coming, and nothing before that.
    const delivery = await this.prisma.runAsPlatform((tx) =>
      tx.delivery.findUnique({
        where: { orderId: order.id },
        include: { driver: { include: { user: { select: { fullName: true, phone: true } } } } },
      }),
    );
    const driver = delivery?.driver
      ? { fullName: delivery.driver.user.fullName, phone: delivery.driver.user.phone, status: delivery.status }
      : null;

    return {
      ...this.toDto(order),
      merchant: { nameAr: merchant?.nameAr ?? "", nameEn: merchant?.nameEn ?? "" },
      driver,
      items: order.items.map((i) => ({
        id: i.id,
        nameAr: i.nameArSnapshot,
        nameEn: i.nameEnSnapshot,
        unitPriceMinor: money(i.unitPriceMinor),
        quantity: i.quantity,
        lineTotalMinor: money(i.lineTotalMinor),
      })),
      timeline: order.statusEvents.map((e) => ({
        status: e.toStatus,
        at: iso(e.createdAt),
        actorType: e.actorType,
      })),
    };
  }

  /**
   * The invoice before the order exists: the same lines, the same pipeline, no
   * side effects. What the customer confirms is what gets written.
   */
  async quote(customerId: string, input: { merchantSlug: unknown; addressId: unknown; items: unknown; paymentMethod: unknown }) {
    const merchantSlug = requireString(input.merchantSlug, "merchantSlug", { max: 80 });
    const addressId = requireString(input.addressId, "addressId", { max: 40 });
    const paymentMethod = requireEnum(input.paymentMethod ?? "CASH_ON_DELIVERY", "paymentMethod", [
      "CASH_ON_DELIVERY",
      "KASHIER_CARD",
    ] as const);
    const items = this.normalizeItems(input.items);

    const merchant = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findUnique({ where: { slug: merchantSlug }, include: { branches: { where: { isActive: true } } } }),
    );
    if (!merchant || merchant.status !== "ACTIVE") throw new NotFoundException("merchant not found");
    if (!merchant.branches[0]) throw new BadRequestException("merchant has no active branch");

    const address = await this.prisma.runAsCustomer(customerId, (tx) =>
      tx.address.findFirst({ where: { id: addressId, customerId }, include: { adminUnit: true } }),
    );
    if (!address) throw new NotFoundException("address not found");

    const products = await this.prisma.runAsPlatform((tx) =>
      tx.product.findMany({ where: { id: { in: items.map((i) => i.productId) }, merchantId: merchant.id } }),
    );
    const productById = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    const lines = items.map((item) => {
      const product = productById.get(item.productId);
      if (!product || !product.isActive || product.status !== "ACTIVE") {
        throw new BadRequestException(`product ${item.productId} is not available`);
      }
      const lineTotal = Number(product.priceMinor) * item.quantity;
      subtotal += lineTotal;
      return {
        productId: product.id,
        nameAr: product.nameAr,
        nameEn: product.nameEn,
        unitPriceMinor: Number(product.priceMinor),
        quantity: item.quantity,
        lineTotalMinor: lineTotal,
      };
    });

    const deliverable = await this.geo.assertDeliverable(address.adminUnitId);
    if (!deliverable.ok) throw new BadRequestException(deliverable.reason);

    const chain = await this.unitChain(address.adminUnitId);
    const zone = await this.prisma.runAsPlatform((tx) =>
      tx.deliveryZone.findFirst({
        where: { merchantId: merchant.id, isActive: true, adminUnitId: { in: chain } },
        include: { feeRules: { where: { isActive: true }, orderBy: { priority: "desc" } } },
      }),
    );
    const rule = zone?.feeRules.find(
      (r) => subtotal >= Number(r.minOrderMinor) && (r.maxOrderMinor === null || subtotal <= Number(r.maxOrderMinor)),
    );
    if (!zone || !rule) throw new BadRequestException("this merchant does not deliver to that address");

    const deliveryFeeMinor = Number(rule.feeMinor);
    const sellerType = (merchant.sellerType ?? "BUSINESS") as SellerType;
    const rules = await this.pricing.rulesFor(merchant.id);
    const breakdown = computePriceBreakdown({
      itemsSubtotalMinor: subtotal,
      deliveryFeeMinor,
      sellerType,
      categoryId: null,
      paymentMethod,
      rules,
    });

    return {
      merchant: { slug: merchant.slug, nameAr: merchant.nameAr, nameEn: merchant.nameEn },
      items: lines,
      ...breakdown,
    };
  }

  async listForCustomer(customerId: string) {
    const orders = await this.prisma.runAsCustomer(customerId, (tx) =>
      tx.order.findMany({ where: { customerId }, orderBy: { placedAt: "desc" }, take: 50 }),
    );
    return orders.map((o) => this.toDto(o));
  }

  /** Merchant side: move an order through the state machine. */
  async updateStatus(
    merchantId: string,
    orderId: string,
    nextStatusRaw: unknown,
    actorId: string,
    note?: string,
    actorType: "CUSTOMER" | "MERCHANT" | "ADMIN" | "DRIVER" | "SYSTEM" = "MERCHANT",
  ) {
    const nextStatus = requireString(nextStatusRaw, "status", { max: 40 });

    return this.prisma.runAsMerchant(merchantId, async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, merchantId } });
      if (!order) throw new NotFoundException("order not found");
      if (order.merchantId !== merchantId) throw new ForbiddenException();

      try {
        assertTransition(order.status as SharedOrderStatus, nextStatus as SharedOrderStatus);
      } catch (error) {
        throw new BadRequestException(error instanceof Error ? error.message : "illegal transition");
      }

      const now = new Date();
      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus as never,
          confirmedAt: nextStatus === "CONFIRMED" ? now : order.confirmedAt,
          deliveredAt: nextStatus === "DELIVERED" ? now : order.deliveredAt,
          cancelledAt: nextStatus.startsWith("CANCELLED") ? now : order.cancelledAt,
          cancelReason: nextStatus.startsWith("CANCELLED") ? (note ?? "cancelled") : order.cancelReason,
          paymentStatus: nextStatus === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY" ? "PAID" : order.paymentStatus,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: nextStatus as never,
          actorType: actorType as never,
          actorId,
          note: note ?? null,
        },
      });

      if (nextStatus === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY") {
        await this.finance.recordCodDelivery(tx, updated);
      }
      if (nextStatus.startsWith("CANCELLED")) {
        // Release reserved stock.
        const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
        for (const item of items) {
          if (!item.productId) continue;
          const product = await tx.product.findUnique({ where: { id: item.productId } });
          if (!product?.trackStock) continue;
          await tx.product.update({ where: { id: product.id }, data: { stockQty: { increment: item.quantity } } });
          await tx.stockMovement.create({
            data: {
              merchantId,
              productId: product.id,
              delta: item.quantity,
              reason: "ORDER_CANCELLED",
              refType: "order",
              refId: order.id,
            },
          });
        }
      }

      return this.toDto(updated);
    });
  }

  async listForMerchant(merchantId: string, status?: string) {
    const orders = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.order.findMany({
        where: { merchantId, ...(status ? { status: status as never } : {}) },
        orderBy: { placedAt: "desc" },
        take: 100,
        include: { items: true },
      }),
    );
    return orders.map((o) => ({
      ...this.toDto(o),
      itemCount: o.items.reduce((acc, i) => acc + i.quantity, 0),
    }));
  }

  /** [address unit, its parent, its grandparent, ...] up to the governorate. */
  private async unitChain(adminUnitId: string): Promise<string[]> {
    const chain: string[] = [];
    let current: string | null = adminUnitId;
    for (let depth = 0; depth < 10 && current; depth += 1) {
      const unit: { id: string; parentId: string | null } | null = await this.prisma.runAsPlatform((tx) =>
        tx.adminUnit.findUnique({ where: { id: current as string }, select: { id: true, parentId: true } }),
      );
      if (!unit) break;
      chain.push(unit.id);
      current = unit.parentId;
    }
    return chain;
  }

  private normalizeItems(raw: unknown): NormalizedItem[] {
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new BadRequestException("items must be a non-empty array");
    }
    if (raw.length > 50) throw new BadRequestException("too many items in one order");
    return raw.map((entry, index) => {
      if (!entry || typeof entry !== "object") throw new BadRequestException(`items[${index}] is invalid`);
      const item = entry as Record<string, unknown>;
      return {
        productId: requireString(item.productId, `items[${index}].productId`, { max: 40 }),
        quantity: requireInt(item.quantity, `items[${index}].quantity`, { min: 1, max: 99 }),
        notes: item.notes === undefined ? undefined : requireString(item.notes, `items[${index}].notes`, { max: 200 }),
      };
    });
  }

  private toDto(order: {
    id: string;
    code: string;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    itemsSubtotalMinor: bigint;
    deliveryFeeMinor: bigint;
    discountMinor: bigint;
    totalMinor: bigint;
    commissionMinor: bigint;
    merchantNetMinor: bigint;
    commissionRateBps: number;
    pricingSnapshot?: unknown;
    placedAt: Date;
  }) {
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      itemsSubtotalMinor: money(order.itemsSubtotalMinor),
      deliveryFeeMinor: money(order.deliveryFeeMinor),
      discountMinor: money(order.discountMinor),
      totalMinor: money(order.totalMinor),
      commissionMinor: money(order.commissionMinor),
      commissionRateBps: order.commissionRateBps,
      merchantNetMinor: money(order.merchantNetMinor),
      // the exact breakdown the customer was quoted, frozen at order time
      pricingSnapshot: order.pricingSnapshot ?? null,
      createdAt: iso(order.placedAt),
    };
  }
}
