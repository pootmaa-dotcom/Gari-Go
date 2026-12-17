import { Module } from "@nestjs/common";
import { FinanceModule } from "../finance/finance.module";
import { OrdersModule } from "../orders/orders.module";
import { MerchantContextGuard } from "../../common/guards";
import { MerchantController } from "./merchant.controller";
import { MerchantService } from "./merchant.service";

@Module({
  imports: [FinanceModule, OrdersModule],
  controllers: [MerchantController],
  providers: [MerchantService, MerchantContextGuard],
})
export class MerchantModule {}
