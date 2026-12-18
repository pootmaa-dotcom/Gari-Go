import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, Res, UseGuards } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { resolveUpload } from "../../common/uploads";
import { CurrentUser, auditActor, type AuthUser } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { PrismaService } from "../../common/prisma.service";
import { AuditService } from "../../common/audit.service";
import { decimal, iso, money } from "../../common/serialize";
import { requireEnum, requireInt, requireMinor, requireString } from "../../common/validation";
import { FinanceService } from "../finance/finance.service";
import { OrdersService } from "../orders/orders.service";

type RawResponse = { setHeader(name: string, value: string): void };

@Controller("admin")
@UseGuards(PermissionsGuard)
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
    private readonly finance: FinanceService,
  ) {}

  /** Money figures are finance-only, on every route that carries one. */
  private canSeeMoney(user: AuthUser): boolean {
    if (user.role === "ADMIN") return true;
    return (user.permissions ?? []).includes("FINANCE_VIEW");
  }

  @Get("merchants")
  @RequirePermission("MERCHANTS_REVIEW")
  async merchants(@Query("status") status?: string) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findMany({
        where: status ? { status: status as never } : {},
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { governorate: { select: { nameEn: true, code: true } } },
      }),
    );
    return rows.map((m) => ({
      id: m.id,
      slug: m.slug,
      nameEn: m.nameEn,
      nameAr: m.nameAr,
      status: m.status,
      governorate: m.governorate.nameEn,
      createdAt: iso(m.createdAt),
    }));
  }

  @Post("merchants/:id/status")
  @RequirePermission("MERCHANTS_REVIEW")
  async setMerchantStatus(
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    const status = requireEnum(body.status, "status", [
      "DRAFT",
      "PENDING_REVIEW",
      "ACTIVE",
      "SUSPENDED",
      "CLOSED",
    ] as const);
    const before = await this.prisma.runAsPlatform((tx) => tx.merchant.findUnique({ where: { id } }));
    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.update({
        where: { id },
        data: {
          status,
          approvedAt: status === "ACTIVE" ? new Date() : before?.approvedAt ?? null,
          suspendedAt: status === "SUSPENDED" ? new Date() : null,
        },
      }),
    );
    await this.audit.record({
      ...auditActor(user),
      action: "MERCHANT_STATUS_CHANGED",
      entityType: "merchant",
      entityId: id,
      before: { status: before?.status ?? null },
      after: { status },
    });
    return { id: updated.id, status: updated.status };
  }

  @Get("finance/replay/:merchantId")
  @RequirePermission("FINANCE_VIEW")
  replay(@Param("merchantId") merchantId: string) {
    return this.finance.replay(merchantId);
  }

  @Post("orders/:id/refund")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async refund(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const result = await this.finance.refund({
      orderId: id,
      amountMinor: Number(requireMinor(body.amountMinor, "amountMinor")),
      reason: body.reason === undefined ? null : requireString(body.reason, "reason", { max: 300 }),
      issuedBy: user.staffId ?? user.userId,
      issuedByEmail: user.email ?? null,
    });
    await this.audit.record({
      ...auditActor(user),
      action: "ORDER_REFUNDED",
      entityType: "order",
      entityId: id,
      after: { amountMinor: result.amountMinor, merchantShareMinor: result.merchantShareMinor },
    });
    return result;
  }

  @Get("settlements")
  @RequirePermission("FINANCE_VIEW")
  async settlements() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.settlement.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { merchant: { select: { nameEn: true, nameAr: true } } },
      }),
    );
    return rows.map((s) => ({
      id: s.id,
      code: s.code,
      merchant: s.merchant.nameAr || s.merchant.nameEn,
      status: s.status,
      netMinor: money(s.netMinor),
      orderCount: s.orderCount,
      periodStart: iso(s.periodStart),
      periodEnd: iso(s.periodEnd),
      payoutReference: s.payoutReference,
    }));
  }

  @Get("merchants/:id/verifications")
  @RequirePermission("MERCHANTS_REVIEW")
  async verifications(@Param("id") id: string) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerification.findMany({ where: { merchantId: id }, orderBy: { field: "asc" } }),
    );
    const requirements = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerificationRequirement.findMany({ where: { isActive: true } }),
    );
    return rows.map((row) => ({
      field: row.field,
      labelAr: requirements.find((r) => r.field === row.field)?.labelAr ?? row.field,
      status: row.status,
      value: row.value,
      documentUrl: row.documentUrl,
      hasFile: Boolean(row.filePath),
      fileName: row.fileName,
      fileMime: row.fileMime,
      fileSizeBytes: row.fileSizeBytes,
      note: row.note,
    }));
  }

  /** The reviewer opens the uploaded file itself, not a link they have to trust. */
  @Get("merchants/:id/verifications/:field/file")
  @RequirePermission("MERCHANTS_REVIEW")
  async verificationFile(@Param("id") id: string, @Param("field") field: string, @Res() res: RawResponse) {
    const allowed = ["NATIONAL_ID", "COMMERCIAL_REGISTER", "TAX_CARD", "BANK_ACCOUNT", "STORE_FRONT_PHOTO", "BUSINESS_LICENSE"];
    if (!allowed.includes(field)) throw new NotFoundException("no document for that field");
    const row = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerification.findFirst({ where: { merchantId: id, field: field as never } }),
    );
    if (!row) throw new NotFoundException("no document for that field");
    if (!row.filePath) throw new NotFoundException("this document was sent as a link, not a file");
    const full = resolveUpload(row.filePath);
    if (!full) throw new NotFoundException("the stored file is missing");
    res.setHeader("content-type", row.fileMime ?? "application/octet-stream");
    res.setHeader("content-disposition", `inline; filename="${row.filePath.split("/").pop() ?? "document"}"`);
    res.setHeader("cache-control", "private, no-store");
    createReadStream(full).pipe(res as unknown as NodeJS.WritableStream);
  }

  @Post("merchants/:id/verifications/:field/review")
  @RequirePermission("MERCHANTS_REVIEW")
  async reviewVerification(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Param("field") field: string,
    @Body() body: Record<string, unknown>,
  ) {
    const decision = requireEnum(body.decision, "decision", ["APPROVE", "REJECT"] as const);
    const note = body.note === undefined || body.note === null ? null : requireString(body.note, "note", { max: 300 });
    if (decision === "REJECT" && !note) throw new BadRequestException("a rejection needs a reason the seller can read");

    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerification.update({
        where: { merchantId_field: { merchantId: id, field: field as never } },
        data: {
          status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
          note,
          reviewedAt: new Date(),
          reviewedBy: user.staffId ?? user.userId,
        },
      }),
    );
    await this.audit.record({
      ...auditActor(user),
      action: decision === "APPROVE" ? "SELLER_DOCUMENT_APPROVED" : "SELLER_DOCUMENT_REJECTED",
      entityType: "merchant",
      entityId: id,
      after: { field, note },
    });
    return { field: updated.field, status: updated.status, note: updated.note };
  }

  @Get("orders")
  @RequirePermission("ORDERS_VIEW")
  async listOrders(@CurrentUser() user: AuthUser, @Query("status") status?: string) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.order.findMany({
        where: status ? { status: status as never } : {},
        orderBy: { placedAt: "desc" },
        take: 60,
        include: {
          merchant: { select: { nameEn: true, nameAr: true } },
          items: { select: { quantity: true } },
          // who is carrying it, so the assignment screen can tell an assigned
          // order from one still waiting for a driver
          delivery: { include: { driver: { include: { user: { select: { fullName: true, phone: true } } } } } },
        },
      }),
    );
    return rows.map((o) => ({
      id: o.id,
      code: o.code,
      status: o.status,
      // the console is Arabic; the seller's Arabic name is the one to show
      merchant: o.merchant.nameAr || o.merchant.nameEn,
      totalMinor: money(o.totalMinor),
      // The customer's own total is order data; the platform's cut is revenue
      // and belongs to finance alone.
      commissionMinor: this.canSeeMoney(user) ? money(o.commissionMinor) : null,
      itemCount: o.items.reduce((a, i) => a + i.quantity, 0),
      placedAt: iso(o.placedAt),
      paymentMethod: o.paymentMethod,
      // the same payment state the customer and the merchant see
      paymentStatus: o.paymentStatus,
      driver: o.delivery?.driver
        ? { id: o.delivery.driver.id, fullName: o.delivery.driver.user.fullName, phone: o.delivery.driver.user.phone, deliveryStatus: o.delivery.status }
        : null,
    }));
  }

  @Post("orders/:id/status")
  @RequirePermission("ORDERS_MANAGE")
  async setOrderStatus(
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    const order = await this.prisma.runAsPlatform((tx) => tx.order.findUnique({ where: { id } }));
    if (!order) throw new NotFoundException("order not found");
    const result = await this.orders.updateStatus(order.merchantId, id, body.status, user.userId, "admin action");
    await this.audit.record({
      ...auditActor(user),
      action: "ORDER_STATUS_CHANGED_BY_ADMIN",
      entityType: "order",
      entityId: id,
      before: { status: order.status },
      after: { status: body.status },
    });
    return result;
  }

  @Get("commission-rules")
  @RequirePermission("FINANCE_VIEW")
  async commissionRules() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.commissionRule.findMany({
        orderBy: [{ effectiveFrom: "desc" }],
        take: 50,
        include: { merchant: { select: { nameEn: true } } },
      }),
    );
    return rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      merchant: r.merchant?.nameEn ?? null,
      rateBps: r.rateBps,
      fixedFeeMinor: money(r.fixedFeeMinor),
      basis: r.basis,
      effectiveFrom: iso(r.effectiveFrom),
      effectiveTo: iso(r.effectiveTo),
    }));
  }

  @Post("commission-rules")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async createCommissionRule(@Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    const rateBps = requireInt(body.rateBps, "rateBps", { min: 0, max: 10000 });
    const scope = requireEnum(body.scope ?? "PLATFORM", "scope", ["PLATFORM", "MERCHANT", "CATEGORY"] as const);
    const merchantId = scope === "MERCHANT" ? requireString(body.merchantId, "merchantId", { max: 40 }) : null;
    const created = await this.prisma.runAsPlatform(async (tx) => {
      // Close the previous rule of the same scope so history stays clean.
      await tx.commissionRule.updateMany({
        where: { scope, merchantId, effectiveTo: null },
        data: { effectiveTo: new Date() },
      });
      return tx.commissionRule.create({
        data: {
          scope,
          merchantId,
          rateBps,
          fixedFeeMinor: body.fixedFeeMinor === undefined ? 0n : requireMinor(body.fixedFeeMinor, "fixedFeeMinor"),
          basis: (body.basis === "GOODS_PLUS_DELIVERY" ? "GOODS_PLUS_DELIVERY" : "GOODS_SUBTOTAL") as never,
          createdById: user.userId,
        },
      });
    });
    await this.audit.record({
      ...auditActor(user),
      action: "COMMISSION_RULE_CREATED",
      entityType: "commission_rule",
      entityId: created.id,
      after: { scope: created.scope, merchantId, rateBps: created.rateBps },
    });
    return { id: created.id, scope: created.scope, rateBps: created.rateBps };
  }

  @Get("zones")
  @RequirePermission("GEO_MANAGE")
  async zones() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.deliveryZone.findMany({
        orderBy: { createdAt: "asc" },
        take: 100,
        include: {
          adminUnit: { select: { nameEn: true, nameAr: true, level: true, governorate: { select: { nameEn: true, code: true } } } },
          merchant: { select: { nameEn: true } },
          feeRules: { orderBy: { minOrderMinor: "asc" } },
        },
      }),
    );
    return rows.map((z) => ({
      id: z.id,
      nameEn: z.nameEn,
      nameAr: z.nameAr,
      merchant: z.merchant?.nameEn ?? "Platform",
      governorate: z.adminUnit?.governorate.nameEn ?? "—",
      area: z.adminUnit?.nameEn ?? "—",
      level: z.adminUnit?.level ?? "—",
      feeRules: z.feeRules.map((r) => ({
        minOrderMinor: money(r.minOrderMinor),
        maxOrderMinor: r.maxOrderMinor === null ? null : money(r.maxOrderMinor),
        feeMinor: money(r.feeMinor),
        etaMinMinutes: r.etaMinMinutes,
        etaMaxMinutes: r.etaMaxMinutes,
      })),
    }));
  }

  @Get("users")
  @RequirePermission("STAFF_MANAGE")
  async users() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 60,
        select: {
          id: true, fullName: true, phone: true, role: true, isActive: true, createdAt: true,
          merchantMembers: { select: { role: true, merchant: { select: { nameEn: true } } } },
        },
      }),
    );
    return rows.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      merchant: u.merchantMembers[0]?.merchant.nameEn ?? null,
      merchantRole: u.merchantMembers[0]?.role ?? null,
      createdAt: iso(u.createdAt),
    }));
  }

  @Get("overview")
  @RequirePermission("ORDERS_VIEW")
  async overview(@CurrentUser() user: AuthUser) {
    const [merchants, orders] = await this.prisma.runAsPlatform(async (tx) => {
      const merchantCount = await tx.merchant.count({ where: { status: "ACTIVE" } });
      const orderCount = await tx.order.count();
      return [merchantCount, orderCount] as const;
    });

    // Every figure that comes from money - sales value, commission, payouts -
    // is behind FINANCE_VIEW. An orders-only account gets counts and nothing
    // that adds up to a currency amount.
    const canSeeMoney = this.canSeeMoney(user);
    const base = { activeMerchants: merchants, orders, moneyVisible: canSeeMoney };
    if (!canSeeMoney) return base;

    const revenue = await this.prisma.runAsPlatform((tx) =>
      tx.order.aggregate({
        where: { status: "DELIVERED" },
        _sum: { commissionMinor: true, totalMinor: true },
      }),
    );
    return {
      ...base,
      deliveredGmvMinor: money(revenue._sum.totalMinor ?? 0n),
      commissionMinor: money(revenue._sum.commissionMinor ?? 0n),
    };
  }
}
