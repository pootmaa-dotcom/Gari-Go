import { Module } from "@nestjs/common";
import { AdminGeoController } from "./admin-geo.controller";
import { GeoController } from "./geo.controller";
import { GeoService } from "./geo.service";

@Module({ controllers: [GeoController, AdminGeoController], providers: [GeoService], exports: [GeoService] })
export class GeoModule {}
