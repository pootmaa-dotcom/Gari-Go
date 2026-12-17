import { Module } from "@nestjs/common";
import { FinanceModule } from "../finance/finance.module";
import { GeoModule } from "../geo/geo.module";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";

@Module({
  imports: [FinanceModule, GeoModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
