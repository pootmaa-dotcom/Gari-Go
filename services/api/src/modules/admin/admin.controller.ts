import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/context";
import { RolesGuard } from "../../common/guards";
import { PrismaService } from "../../common/prisma.service";
import { decimal, iso, money } from "../../common/serialize";
import { requireEnum, requireString } from "../../common/validation";

@Controller("admin")
@UseGuards(RolesGuard)
@Roles("ADMIN", "SUPPORT")
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("merchants")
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
      commissionBps: m.defaultCommissionBps,
      createdAt: iso(m.createdAt),
    }));
  }

  @Post("merchants/:id/status")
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
    await this.prisma.runAsPlatform((tx) =>
      tx.adminAuditLog.create({
        data: {
          actorId: user.userId,
          action: "MERCHANT_STATUS_CHANGED",
          entityType: "merchant",
          entityId: id,
          before: { status: before?.status ?? null },
          after: { status },
        },
      }),
    );
    return { id: updated.id, status: updated.status };
  }

  @Get("settlements")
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
      merchant: s.merchant.nameEn,
      status: s.status,
      netMinor: money(s.netMinor),
      orderCount: s.orderCount,
      periodStart: iso(s.periodStart),
      periodEnd: iso(s.periodEnd),
    }));
  }

  @Get("overview")
  async overview() {
    const [merchants, orders, revenue] = await this.prisma.runAsPlatform(async (tx) => {
      const merchantCount = await tx.merchant.count({ where: { status: "ACTIVE" } });
      const orderCount = await tx.order.count();
      const revenue = await tx.order.aggregate({
        where: { status: "DELIVERED" },
        _sum: { commissionMinor: true, totalMinor: true },
      });
      return [merchantCount, orderCount, revenue] as const;
    });
    return {
      activeMerchants: merchants,
      orders: orders,
      deliveredGmvMinor: money(revenue._sum.totalMinor ?? 0n),
      commissionMinor: money(revenue._sum.commissionMinor ?? 0n),
    };
  }
}
