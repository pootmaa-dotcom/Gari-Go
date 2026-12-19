import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { PrismaModule } from "./common/prisma.module";
import { AuthGuard, RolesGuard } from "./common/guards";
import { ThrottleGuard } from "./common/throttle.guard";
import { AdminModule } from "./modules/admin/admin.module";
import { AccountsModule } from "./modules/accounts/accounts.module";
import { AuthModule } from "./modules/auth/auth.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { FinanceModule } from "./modules/finance/finance.module";
import { GeoModule } from "./modules/geo/geo.module";
import { HealthModule } from "./modules/health/health.module";
import { MerchantModule } from "./modules/merchant/merchant.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { PricingModule } from "./modules/pricing/pricing.module";
import { MediaModule } from "./modules/media/media.module";
import { DriversModule } from "./modules/drivers/drivers.module";
import { StaffModule } from "./modules/staff/staff.module";

@Module({
  imports: [
    PrismaModule,
    HealthModule,
    GeoModule,
    AuthModule,
    CatalogModule,
    OrdersModule,
    MerchantModule,
    PaymentsModule,
    PricingModule,
    DriversModule,
    MediaModule,
    FinanceModule,
    AdminModule,
    AccountsModule,
    StaffModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottleGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
