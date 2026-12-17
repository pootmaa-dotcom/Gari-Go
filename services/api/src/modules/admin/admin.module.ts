import { Module } from "@nestjs/common";
import { FinanceModule } from "../finance/finance.module";
import { OrdersModule } from "../orders/orders.module";
import { AdminController } from "./admin.controller";
import { PermissionsGuard } from "../../common/permissions.guard";

@Module({ imports: [OrdersModule, FinanceModule], controllers: [AdminController] })
export class AdminModule {}
