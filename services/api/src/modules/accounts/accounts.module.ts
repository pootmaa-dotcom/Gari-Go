import { Module } from "@nestjs/common";
import { PermissionsGuard } from "../../common/permissions.guard";
import { AccountsController } from "./accounts.controller";
import { AccountsService } from "./accounts.service";

@Module({
  controllers: [AccountsController],
  providers: [AccountsService, PermissionsGuard],
  exports: [AccountsService],
})
export class AccountsModule {}
