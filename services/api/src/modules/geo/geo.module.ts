import { Module } from "@nestjs/common";
import { AdminGeoController } from "./admin-geo.controller";
import { GeoController } from "./geo.controller";
import { GeoService } from "./geo.service";
import { PermissionsGuard } from "../../common/permissions.guard";

@Module({ controllers: [GeoController, AdminGeoController], providers: [GeoService, PermissionsGuard], exports: [GeoService] })
export class GeoModule {}
