import { Controller, Get, Param, ParseIntPipe } from "@nestjs/common";
import { Public } from "../../common/context";
import { GeoService } from "./geo.service";

@Controller("geo")
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Public()
  @Get("locations")
  async locations() {
    return { locations: await this.geo.locations() };
  }

  @Public()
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
