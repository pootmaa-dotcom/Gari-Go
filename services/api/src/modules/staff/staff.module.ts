import { Module } from "@nestjs/common";
import { TokenService } from "../../common/tokens";
import { PermissionsGuard } from "../../common/permissions.guard";
import { StaffAdminController, StaffAuthController } from "./staff.controller";
import { StaffService } from "./staff.service";

@Module({
  controllers: [StaffAuthController, StaffAdminController],
  providers: [StaffService, TokenService, PermissionsGuard],
  exports: [StaffService],
})
export class StaffModule {}
