import { Controller, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import { Public, Roles } from "../../common/context";
import { RolesGuard } from "../../common/guards";
import { GeoService } from "./geo.service";

@Controller("geo")
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Public()
  @Get("locations")
  async locations() {
    return { locations: await this.geo.locations() };
  }

  @UseGuards(RolesGuard)
  @Roles("ADMIN")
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
