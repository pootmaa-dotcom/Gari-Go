import { Module } from "@nestjs/common";
import { FinanceAdminController } from "./finance.controller";
import { FinanceService } from "./finance.service";
import { PermissionsGuard } from "../../common/permissions.guard";

@Module({
  controllers: [FinanceAdminController],
  providers: [PermissionsGuard, FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
