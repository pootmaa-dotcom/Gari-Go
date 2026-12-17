import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, auditActor, type AuthUser } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { FinanceService } from "./finance.service";
import { AuditService } from "../../common/audit.service";

@Controller("admin/finance")
@UseGuards(PermissionsGuard)
export class FinanceAdminController {
  constructor(
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
  ) {}

  @Get("integrity")
  @RequirePermission("FINANCE_VIEW")
  integrity() {
    return this.finance.integrity();
  }

  @Post("settlements/:id/approve")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async approve(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const result = await this.finance.approveSettlement(id, user.userId);
    await this.audit.record({
      ...auditActor(user),
      action: "SETTLEMENT_APPROVED",
      entityType: "settlement",
      entityId: id,
      after: { status: "APPROVED" },
    });
    return result;
  }

  @Post("settlements/:id/pay")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async pay(@Param("id") id: string, @CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const reference = typeof body?.payoutReference === "string" ? body.payoutReference : null;
    const result = await this.finance.markSettlementPaid(id, user.userId, reference);
    await this.audit.record({
      ...auditActor(user),
      action: "SETTLEMENT_PAID",
      entityType: "settlement",
      entityId: id,
      after: { status: "PAID", payoutReference: reference },
    });
    return result;
  }
}
