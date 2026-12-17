import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, auditActor, type AuthUser } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { AuditService } from "../../common/audit.service";
import { GeoService } from "./geo.service";
import { requireEnum, requireInt, requireString } from "../../common/validation";

/**
 * Geography administration. Every level below the governorate is a row, so the
 * owner can add, rename, reorder, hide, close or archive any node from here
 * without a code change or a deploy.
 */
@Controller("admin/geo")
@UseGuards(PermissionsGuard)
@RequirePermission("GEO_MANAGE")
export class AdminGeoController {
  constructor(
    private readonly geo: GeoService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  tree() {
    return this.geo.adminTree();
  }

  @Post("units")
  async createUnit(@Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    const created = await this.geo.createUnit({
      governorateCode: requireInt(body.governorateCode, "governorateCode", { min: 1, max: 27 }),
      parentId: body.parentId === undefined || body.parentId === null ? null : requireString(body.parentId, "parentId", { max: 40 }),
      level: requireEnum(body.level, "level", ["MARKAZ", "NEIGHBORHOOD", "CITY", "DISTRICT"] as const),
      nameAr: requireString(body.nameAr, "nameAr", { max: 120 }),
      nameEn: requireString(body.nameEn ?? body.nameAr, "nameEn", { max: 120 }),
      isVisible: body.isVisible === true,
      isOpen: body.isOpen !== false,
    });
    await this.audit.record({
      ...auditActor(user),
      action: "GEO_UNIT_CREATED",
      entityType: "admin_unit",
      entityId: created.id,
      after: { nameAr: created.nameAr, level: created.level },
    });
    return created;
  }

  @Patch("units/:id")
  async updateUnit(@Param("id") id: string, @Body() body: Record<string, unknown>, @CurrentUser() user: AuthUser) {
    const updated = await this.geo.updateUnit(id, {
      nameAr: body.nameAr === undefined ? undefined : requireString(body.nameAr, "nameAr", { max: 120 }),
      nameEn: body.nameEn === undefined ? undefined : requireString(body.nameEn, "nameEn", { max: 120 }),
      sortOrder: body.sortOrder === undefined ? undefined : requireInt(body.sortOrder, "sortOrder", { min: 0, max: 9999 }),
      isVisible: body.isVisible === undefined ? undefined : body.isVisible === true,
      isOpen: body.isOpen === undefined ? undefined : body.isOpen === true,
      archived: body.archived === undefined ? undefined : body.archived === true,
    });
    await this.audit.record({
      ...auditActor(user),
      action: "GEO_UNIT_UPDATED",
      entityType: "admin_unit",
      entityId: id,
      after: body,
    });
    return updated;
  }

  @Patch("governorates/:code")
  async updateGovernorate(
    @Param("code", ParseIntPipe) code: number,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    const updated = await this.geo.updateGovernorate(code, {
      isVisible: body.isVisible === undefined ? undefined : body.isVisible === true,
      isOpen: body.isOpen === undefined ? undefined : body.isOpen === true,
    });
    await this.audit.record({
      ...auditActor(user),
      action: "GOVERNORATE_UPDATED",
      entityType: "governorate",
      entityId: String(code),
      after: body,
    });
    return updated;
  }
}
