import { Controller, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import { Public } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { GeoService } from "./geo.service";

@Controller("geo")
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Public()
  @Get("locations")
  async locations() {
    return { locations: await this.geo.locations() };
  }

  @UseGuards(PermissionsGuard)
  @RequirePermission("GEO_MANAGE")
  @Get("governorates")
  async governorates() {
    return { governorates: await this.geo.governorates() };
  }

  @Public()
  @Get("governorates/:code/units")
  async units(@Param("code", ParseIntPipe) code: number) {
    return { code, units: await this.geo.unitsForGovernorate(code) };
  }
}
