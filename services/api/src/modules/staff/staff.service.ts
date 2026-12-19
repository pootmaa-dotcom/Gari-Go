import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { AuditService } from "../../common/audit.service";
import { PrismaService } from "../../common/prisma.service";
import { hashPassword, TokenService, verifyPassword } from "../../common/tokens";
import { ALL_PERMISSIONS, isPermission, type Permission } from "../../common/permissions";
import { requirePassword, requireString } from "../../common/validation";
import type { AuthUser } from "../../common/context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  private permissionsOf(user: AuthUser): Permission[] {
    if (user.role === "ADMIN") return ALL_PERMISSIONS;
    return (user.permissions ?? []).filter(isPermission);
  }

  /** A staff member can never hand out more than they hold. */
  private assertCanGrant(user: AuthUser, requested: Permission[]): void {
    const held = this.permissionsOf(user);
    const excess = requested.filter((permission) => !held.includes(permission));
    if (excess.length > 0) {
      throw new ForbiddenException(`cannot grant permissions you do not hold: ${excess.join(", ")}`);
    }
  }

  async login(email: unknown, password: unknown) {
    const address = requireString(email, "email", { max: 200 }).toLowerCase();
    const secret = requireString(password, "password", { max: 128 });

    const staff = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({ where: { email: address }, include: { role: true } }),
    );
    if (staff?.lockedUntil && staff.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException("too many failed attempts, try again later");
    }
    if (!staff || !staff.isActive || !verifyPassword(secret, staff.passwordHash)) {
      if (staff) {
        const failed = staff.failedLoginCount + 1;
        await this.prisma.runAsPlatform((tx) =>
          tx.staffAccount.update({
            where: { id: staff.id },
            data: { failedLoginCount: failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null },
          }),
        );
      }
      throw new UnauthorizedException("email or password is incorrect");
    }

    await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.update({
        where: { id: staff.id },
        data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
      }),
    );

    // A password someone else set: a ticket to choose a new one, no session.
    if (staff.mustChangePassword) {
      await this.audit.record({
        action: "STAFF_LOGIN_PASSWORD_CHANGE_REQUIRED",
        entityType: "staff_account",
        entityId: staff.id,
      });
      return {
        mustChangePassword: true as const,
        changeToken: this.tokens.signPasswordChange({ sub: staff.id, staff: true }),
      };
    }

    const accessToken = this.tokens.signAccess({
      sub: staff.id,
      role: "STAFF",
      typ: "staff",
      email: staff.email,
      tv: staff.tokenVersion,
    });
    const refresh = this.tokens.newRefreshToken();
    await this.prisma.runAsPlatform((tx) =>
      tx.staffSession.create({
        data: { staffId: staff.id, tokenHash: refresh.hash, expiresAt: refresh.expiresAt },
      }),
    );

    return {
      accessToken,
      refreshToken: refresh.token,
      staff: {
        id: staff.id,
        email: staff.email,
        fullName: staff.fullName,
        role: staff.role.key,
        roleNameAr: staff.role.nameAr,
        permissions: staff.role.permissions,
      },
    };
  }

  /**
   * A staff account can change its own password, and doing so ends every other
   * session it had: refresh sessions are revoked and the token version is
   * bumped, so access tokens issued before the change stop working at once.
   */
  async changePassword(staffId: string, input: { currentPassword: unknown; newPassword: unknown }) {
    const current = requireString(input.currentPassword, "currentPassword", { max: 128 });
    const next = requirePassword(input.newPassword);

    const staff = await this.prisma.runAsPlatform((tx) => tx.staffAccount.findUnique({ where: { id: staffId } }));
    if (!staff || !staff.isActive) throw new UnauthorizedException();
    if (!verifyPassword(current, staff.passwordHash)) {
      await this.audit.record({ action: "STAFF_PASSWORD_CHANGE_FAILED", entityType: "staff_account", entityId: staffId });
      throw new UnauthorizedException("current password is incorrect");
    }
    if (verifyPassword(next, staff.passwordHash)) {
      throw new BadRequestException("the new password must be different from the current one");
    }

    await this.prisma.runAsPlatform(async (tx) => {
      await tx.staffAccount.update({
        where: { id: staffId },
        data: { passwordHash: hashPassword(next), tokenVersion: { increment: 1 }, mustChangePassword: false },
      });
      await tx.staffSession.updateMany({ where: { staffId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.audit.record({ action: "STAFF_PASSWORD_CHANGED", entityType: "staff_account", entityId: staffId });
    return { changed: true, otherSessionsRevoked: true };
  }

  /**
   * The forced change after an admin reset. The ticket from sign-in is the only
   * credential: no session exists yet, by design.
   */
  async forcedPasswordChange(input: { changeToken: unknown; newPassword: unknown }) {
    const ticket = requireString(input.changeToken, "changeToken", { max: 4000 });
    const next = requirePassword(input.newPassword);

    let claims: { sub: string; staff: boolean };
    try {
      claims = this.tokens.verifyPasswordChange(ticket);
    } catch {
      throw new UnauthorizedException("this password change link has expired, sign in again");
    }
    if (!claims.staff) throw new UnauthorizedException("this password change link is not for a staff account");

    const staff = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({ where: { id: claims.sub }, include: { role: true } }),
    );
    if (!staff || !staff.isActive) throw new UnauthorizedException("staff account is not active");
    if (verifyPassword(next, staff.passwordHash)) {
      throw new BadRequestException("choose a password different from the one you were given");
    }

    await this.prisma.runAsPlatform(async (tx) => {
      await tx.staffAccount.update({
        where: { id: staff.id },
        data: { passwordHash: hashPassword(next), tokenVersion: { increment: 1 }, mustChangePassword: false },
      });
      await tx.staffSession.updateMany({ where: { staffId: staff.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.audit.record({ action: "STAFF_PASSWORD_CHANGED_AFTER_RESET", entityType: "staff_account", entityId: staff.id });

    // Signed in straight away, on the new password.
    return this.login(staff.email, next);
  }

  async refresh(refreshToken: unknown) {
    if (typeof refreshToken !== "string" || refreshToken.length < 20) {
      throw new UnauthorizedException("invalid refresh token");
    }
    const hash = createHash("sha256").update(refreshToken).digest("hex");
    const session = await this.prisma.runAsPlatform((tx) =>
      tx.staffSession.findUnique({ where: { tokenHash: hash }, include: { staff: { include: { role: true } } } }),
    );
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("refresh token is expired or revoked");
    }
    if (!session.staff.isActive) throw new UnauthorizedException("staff account is not active");
    if (session.staff.mustChangePassword) {
      await this.prisma.runAsPlatform((tx) =>
        tx.staffSession.updateMany({ where: { staffId: session.staff.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      );
      throw new UnauthorizedException("a new password is required before signing in");
    }

    await this.prisma.runAsPlatform((tx) =>
      tx.staffSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } }),
    );
    const accessToken = this.tokens.signAccess({
      sub: session.staff.id,
      role: "STAFF",
      typ: "staff",
      email: session.staff.email,
      // Without this a refreshed token looks like version 0 and is rejected the
      // moment the account has ever changed its password.
      tv: session.staff.tokenVersion,
    });
    const next = this.tokens.newRefreshToken();
    await this.prisma.runAsPlatform((tx) =>
      tx.staffSession.create({
        data: { staffId: session.staff.id, tokenHash: next.hash, expiresAt: next.expiresAt },
      }),
    );
    return { accessToken, refreshToken: next.token, permissions: session.staff.role.permissions };
  }

  async list() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findMany({ orderBy: { createdAt: "asc" }, include: { role: true } }),
    );
    return rows.map((s) => ({
      id: s.id,
      email: s.email,
      fullName: s.fullName,
      roleKey: s.role.key,
      roleNameAr: s.role.nameAr,
      permissions: s.role.permissions,
      isActive: s.isActive,
      lastLoginAt: s.lastLoginAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  async create(actor: AuthUser, body: Record<string, unknown>) {
    const email = requireString(body.email, "email", { max: 200 }).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new BadRequestException("email is not valid");
    const fullName = requireString(body.fullName, "fullName", { min: 2, max: 120 });
    const password = requirePassword(body.password);
    const roleId = requireString(body.roleId, "roleId", { max: 40 });

    const role = await this.prisma.runAsPlatform((tx) => tx.staffRole.findUnique({ where: { id: roleId } }));
    if (!role) throw new NotFoundException("role not found");
    this.assertCanGrant(actor, role.permissions.filter(isPermission));

    const exists = await this.prisma.runAsPlatform((tx) => tx.staffAccount.findUnique({ where: { email } }));
    if (exists) throw new ConflictException("a staff account with this email already exists");

    const created = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.create({
        data: {
          email,
          fullName,
          passwordHash: hashPassword(password),
          roleId,
          createdById: actor.userId,
        },
      }),
    );
    return { id: created.id, email: created.email, roleId: created.roleId };
  }

  async update(actor: AuthUser, staffId: string, body: Record<string, unknown>) {
    const staff = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({ where: { id: staffId }, include: { role: true } }),
    );
    if (!staff) throw new NotFoundException("staff account not found");

    // Guard rails: nobody edits their own account, and nobody can hand out
    // permissions they do not hold.
    if (actor.staffId === staffId) throw new ForbiddenException("you cannot change your own account");

    if (body.roleId !== undefined) {
      const roleId = requireString(body.roleId, "roleId", { max: 40 });
      const role = await this.prisma.runAsPlatform((tx) => tx.staffRole.findUnique({ where: { id: roleId } }));
      if (!role) throw new NotFoundException("role not found");
      this.assertCanGrant(actor, role.permissions.filter(isPermission));
    }

    const deactivating = body.isActive === false;
    if (deactivating) this.assertCanGrant(actor, staff.role.permissions.filter(isPermission));

    const updated = await this.prisma.runAsPlatform(async (tx) => {
      const result = await tx.staffAccount.update({
        where: { id: staffId },
        data: {
          roleId: body.roleId === undefined ? undefined : String(body.roleId),
          isActive: body.isActive === undefined ? undefined : body.isActive === true,
          deactivatedAt: deactivating ? new Date() : body.isActive === true ? null : undefined,
        },
      });
      if (deactivating) {
        // Ending the account ends its sessions immediately.
        await tx.staffSession.updateMany({
          where: { staffId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return result;
    });

    return { id: updated.id, isActive: updated.isActive, roleId: updated.roleId };
  }

  async roles() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.staffRole.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { staff: true } } } }),
    );
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      isSystem: r.isSystem,
      permissions: r.permissions,
      staffCount: r._count.staff,
    }));
  }

  async createRole(actor: AuthUser, body: Record<string, unknown>) {
    const nameAr = requireString(body.nameAr, "nameAr", { max: 80 });
    const key = requireString(body.key ?? nameAr, "key", { max: 60 })
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `role-${Date.now()}`;
    const permissions = this.parsePermissions(body.permissions);
    this.assertCanGrant(actor, permissions.filter(isPermission) as Permission[]);

    const created = await this.prisma.runAsPlatform((tx) =>
      tx.staffRole.create({
        data: { key, nameAr, nameEn: body.nameEn === undefined ? nameAr : requireString(body.nameEn, "nameEn", { max: 80 }), permissions },
      }),
    );
    return { id: created.id, key: created.key, permissions: created.permissions };
  }

  async updateRole(actor: AuthUser, roleId: string, body: Record<string, unknown>) {
    const role = await this.prisma.runAsPlatform((tx) => tx.staffRole.findUnique({ where: { id: roleId } }));
    if (!role) throw new NotFoundException("role not found");

    const permissions = body.permissions === undefined ? role.permissions : this.parsePermissions(body.permissions);
    this.assertCanGrant(actor, permissions.filter(isPermission) as Permission[]);

    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.staffRole.update({
        where: { id: roleId },
        data: {
          nameAr: body.nameAr === undefined ? undefined : requireString(body.nameAr, "nameAr", { max: 80 }),
          permissions,
        },
      }),
    );
    return { id: updated.id, key: updated.key, permissions: updated.permissions };
  }

  private parsePermissions(value: unknown): string[] {
    if (!Array.isArray(value)) throw new BadRequestException("permissions must be an array");
    const unknown = value.filter((item) => !isPermission(item));
    if (unknown.length > 0) throw new BadRequestException(`unknown permissions: ${unknown.join(", ")}`);
    return value as string[];
  }

  async auditTrail(limit = 100) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.adminAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: Math.min(Math.max(limit, 1), 300),
        include: { actor: { select: { fullName: true } } },
      }),
    );
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      // The specific person, never a generic label: staff email, then owner
      // name, then the system itself for rows no person drove.
      actorName: row.actorEmail ?? row.actor?.fullName ?? "النظام",
      actorKind: row.actorStaffId ? "staff" : row.actorId ? "owner" : "system",
      actorEmail: row.actorEmail,
      // The address the action came from: part of what makes a disputed reset
      // checkable rather than a claim.
      ip: row.ip,
      createdAt: row.createdAt.toISOString(),
      after: row.after,
    }));
  }
}
