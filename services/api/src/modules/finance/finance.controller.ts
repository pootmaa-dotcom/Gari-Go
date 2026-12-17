import { Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/context";
import { RolesGuard } from "../../common/guards";
import { FinanceService } from "./finance.service";
import { AuditService } from "../../common/audit.service";

@Controller("admin/finance")
@UseGuards(RolesGuard)
@Roles("ADMIN")
export class FinanceAdminController {
  constructor(
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
  ) {}

  @Get("integrity")
  integrity() {
    return this.finance.integrity();
  }

  @Post("settlements/:id/pay")
  async pay(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const result = await this.finance.markSettlementPaid(id, user.userId);
    await this.audit.record({
      actorId: user.userId,
      action: "SETTLEMENT_PAID",
      entityType: "settlement",
      entityId: id,
      after: { status: "PAID", netMinor: result },
    });
    return result;
  }
}
