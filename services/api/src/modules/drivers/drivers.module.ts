import { Module } from "@nestjs/common";
import { OrdersModule } from "../orders/orders.module";
import { AdminDriversController, DriverController } from "./drivers.controller";
import { DriversService } from "./drivers.service";

@Module({
  imports: [OrdersModule],
  controllers: [AdminDriversController, DriverController],
  providers: [DriversService],
  exports: [DriversService],
})
export class DriversModule {}
