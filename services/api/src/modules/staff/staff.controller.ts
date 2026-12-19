import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { clearSessionCookies, setSessionCookies } from "../../common/cookies";
import { CurrentUser, Public, auditActor, type AuthUser } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { AuditService } from "../../common/audit.service";
import { StaffService } from "./staff.service";

@Controller("auth/staff")
export class StaffAuthController {
  constructor(private readonly staff: StaffService) {}

  @Public()
  @Post("login")
  async login(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.staff.login(body.email, body.password);
    if (!("mustChangePassword" in tokens)) {
      setSessionCookies(res, { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresIn: 900 });
    }
    return tokens;
  }

  /**
   * The change that follows an admin reset. Public because the caller has no
   * session by design: the ticket from sign-in is the credential.
   */
  @Public()
  @Post("password/forced")
  async forcedPasswordChange(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.staff.forcedPasswordChange({
      changeToken: body.changeToken,
      newPassword: body.newPassword,
    });
    if (!("mustChangePassword" in tokens)) {
      setSessionCookies(res, { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresIn: 900 });
    }
    return tokens;
  }

  // Not public: a staff member changes their own password from their session.
  @Post("password")
  changePassword(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    if (!user.staffId) throw new ForbiddenException("staff account required");
    return this.staff.changePassword(user.staffId, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
  }

  @Public()
  @Post("logout")
  logout(@Res({ passthrough: true }) res: Response) {
    clearSessionCookies(res);
    return { loggedOut: true };
  }

  @Post("refresh")
  refresh(@Body() body: Record<string, unknown>) {
    return this.staff.refresh(body.refreshToken);
  }
}

@Controller("admin")
@UseGuards(PermissionsGuard)
export class StaffAdminController {
  constructor(
    private readonly staff: StaffService,
    private readonly audit: AuditService,
  ) {}

  @Get("staff")
  @RequirePermission("STAFF_MANAGE")
  list() {
    return this.staff.list();
  }

  @Post("staff")
  @RequirePermission("STAFF_MANAGE")
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const created = await this.staff.create(user, body);
    await this.audit.record({
      ...auditActor(user),
      actorStaffId: user.staffId ?? null,
      actorEmail: user.email ?? null,
      action: "STAFF_CREATED",
      entityType: "staff_account",
      entityId: created.id,
      after: { email: created.email, roleId: created.roleId },
    });
    return created;
  }

  @Patch("staff/:id")
  @RequirePermission("STAFF_MANAGE")
  async update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const updated = await this.staff.update(user, id, body);
    await this.audit.record({
      ...auditActor(user),
      actorStaffId: user.staffId ?? null,
      actorEmail: user.email ?? null,
      action: body.isActive === false ? "STAFF_DEACTIVATED" : "STAFF_UPDATED",
      entityType: "staff_account",
      entityId: id,
      after: body,
    });
    return updated;
  }

  @Get("roles")
  @RequirePermission("STAFF_MANAGE")
  roles() {
    return this.staff.roles();
  }

  @Post("roles")
  @RequirePermission("STAFF_MANAGE")
  async createRole(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const created = await this.staff.createRole(user, body);
    await this.audit.record({
      ...auditActor(user),
      actorStaffId: user.staffId ?? null,
      actorEmail: user.email ?? null,
      action: "ROLE_CREATED",
      entityType: "staff_role",
      entityId: created.id,
      after: { key: created.key, permissions: created.permissions },
    });
    return created;
  }

  @Patch("roles/:id")
  @RequirePermission("STAFF_MANAGE")
  async updateRole(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const updated = await this.staff.updateRole(user, id, body);
    await this.audit.record({
      ...auditActor(user),
      actorStaffId: user.staffId ?? null,
      actorEmail: user.email ?? null,
      action: "ROLE_PERMISSIONS_CHANGED",
      entityType: "staff_role",
      entityId: id,
      after: { permissions: updated.permissions },
    });
    return updated;
  }

  @Get("audit")
  @RequirePermission("STAFF_MANAGE")
  auditTrail(@Query("limit") limit?: string) {
    return this.staff.auditTrail(limit ? Number(limit) : 100);
  }
}
