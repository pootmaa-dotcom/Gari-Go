import { Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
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

  @Post("settlements/:id/pay")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async pay(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const result = await this.finance.markSettlementPaid(id, user.userId);
    await this.audit.record({
      ...auditActor(user),
      action: "SETTLEMENT_PAID",
      entityType: "settlement",
      entityId: id,
      after: { status: "PAID", netMinor: result },
    });
    return result;
  }
}
