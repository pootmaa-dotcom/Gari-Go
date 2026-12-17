import { Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/context";
import { RolesGuard } from "../../common/guards";
import { FinanceService } from "./finance.service";

@Controller("admin/finance")
@UseGuards(RolesGuard)
@Roles("ADMIN")
export class FinanceAdminController {
  constructor(private readonly finance: FinanceService) {}

  @Get("integrity")
  integrity() {
    return this.finance.integrity();
  }

  @Post("settlements/:id/pay")
  pay(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.finance.markSettlementPaid(id, user.userId);
  }
}
