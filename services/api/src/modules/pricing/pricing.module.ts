import { Module } from "@nestjs/common";
import { AdminFeeRuleController, SellerPricingController } from "./pricing.controller";
import { PricingService } from "./pricing.service";

@Module({
  controllers: [SellerPricingController, AdminFeeRuleController],
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
