import { Module } from "@nestjs/common";
import { AdminDriversController, DriverController } from "./drivers.controller";
import { DriversService } from "./drivers.service";

@Module({
  controllers: [AdminDriversController, DriverController],
  providers: [DriversService],
  exports: [DriversService],
})
export class DriversModule {}
