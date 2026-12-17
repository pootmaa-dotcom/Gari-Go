import { Controller, Get, Param, Query } from "@nestjs/common";
import { Public } from "../../common/context";
import { requireInt } from "../../common/validation";
import { CatalogService } from "./catalog.service";

@Controller("catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get("merchants")
  async merchants(@Query("governorate") governorate?: string, @Query("q") q?: string) {
    return {
      merchants: await this.catalog.merchants({
        governorateCode: governorate ? requireInt(governorate, "governorate", { min: 1, max: 27 }) : undefined,
        search: q,
      }),
    };
  }

  @Public()
  @Get("merchants/:slug")
  merchant(@Param("slug") slug: string) {
    return this.catalog.merchantBySlug(slug);
  }
}
