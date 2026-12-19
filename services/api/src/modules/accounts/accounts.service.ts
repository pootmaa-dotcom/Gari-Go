import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AuditService } from "../../common/audit.service";
import { PrismaService } from "../../common/prisma.service";
import { auditActor, type AuthUser } from "../../common/context";
import { hashPassword, verifyPassword } from "../../common/tokens";
import { ALL_PERMISSIONS, isPermission, type Permission } from "../../common/permissions";
import { requirePassword } from "../../common/validation";

export type AccountKind = "user" | "staff";

export interface AccountRow {
  kind: AccountKind;
  id: string;
  name: string;
  /** phone for a user, email for a staff account */
  identifier: string;
  role: string;
  isActive: boolean;
  /** locked out right now, or was and the lock has run out */
  isLocked: boolean;
  lockedUntil: string | null;
  failedLoginCount: number;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

/**
 * Account administration, for a support person helping someone who is stuck.
 *
 * Three actions, on a customer/merchant/driver account or on a staff account:
 * set the password, activate or deactivate, clear a lockout. Every one of them
 * is audited with the actor, the IP and what changed, and every password change
 * ends the account's sessions.
 *
 * The rails are the point of the module, not decoration:
 *  - nobody acts on their own account through these routes;
 *  - an account can never be handed to someone more privileged than the actor,
 *    so support cannot reset an admin's password and take the account over;
 *  - the last active admin cannot be reset or deactivated, or the platform ends
 *    up with nobody who can administer it;
 *  - nothing here ever returns a password or a password hash.
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private isOwner(actor: AuthUser): boolean {
    return actor.role === "ADMIN";
  }

  private permissionsOf(actor: AuthUser): Permission[] {
    if (this.isOwner(actor)) return ALL_PERMISSIONS;
    return (actor.permissions ?? []).filter(isPermission);
  }

  private assertKind(kind: string): AccountKind {
    if (kind !== "user" && kind !== "staff") {
      throw new BadRequestException("account kind must be user or staff");
    }
    return kind;
  }

  async list(query: { q?: string; kind?: string }): Promise<AccountRow[]> {
    const kind = query.kind === undefined || query.kind === "" ? null : this.assertKind(query.kind);
    const term = (query.q ?? "").trim();
    const now = Date.now();

    const rows: AccountRow[] = [];

    if (kind !== "staff") {
      const users = await this.prisma.runAsPlatform((tx) =>
        tx.user.findMany({
          where: term
            ? {
                OR: [
                  { phone: { contains: term } },
                  { fullName: { contains: term, mode: "insensitive" } },
                  { email: { contains: term, mode: "insensitive" } },
                ],
              }
            : {},
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            phone: true,
            fullName: true,
            role: true,
            isActive: true,
            lockedUntil: true,
            failedLoginCount: true,
            mustChangePassword: true,
            lastLoginAt: true,
          },
        }),
      );
      for (const u of users) {
        rows.push({
          kind: "user",
          id: u.id,
          name: u.fullName,
          identifier: u.phone,
          role: u.role,
          isActive: u.isActive,
          isLocked: Boolean(u.lockedUntil && u.lockedUntil.getTime() > now),
          lockedUntil: u.lockedUntil?.toISOString() ?? null,
          failedLoginCount: u.failedLoginCount,
          mustChangePassword: u.mustChangePassword,
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        });
      }
    }

    if (kind !== "user") {
      const staff = await this.prisma.runAsPlatform((tx) =>
        tx.staffAccount.findMany({
          where: term
            ? {
                OR: [
                  { email: { contains: term, mode: "insensitive" } },
                  { fullName: { contains: term, mode: "insensitive" } },
                ],
              }
            : {},
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { role: { select: { key: true, nameAr: true } } },
        }),
      );
      for (const s of staff) {
        rows.push({
          kind: "staff",
          id: s.id,
          name: s.fullName,
          identifier: s.email,
          role: s.role.key,
          isActive: s.isActive,
          isLocked: Boolean(s.lockedUntil && s.lockedUntil.getTime() > now),
          lockedUntil: s.lockedUntil?.toISOString() ?? null,
          failedLoginCount: s.failedLoginCount,
          mustChangePassword: s.mustChangePassword,
          lastLoginAt: s.lastLoginAt?.toISOString() ?? null,
        });
      }
    }

    return rows;
  }

  /** Loads the target and enforces every rail that does not depend on the action. */
  private async loadTarget(actor: AuthUser, kind: AccountKind, id: string) {
    if (kind === "user") {
      const target = await this.prisma.runAsPlatform((tx) =>
        tx.user.findUnique({
          where: { id },
          select: {
            id: true,
            phone: true,
            fullName: true,
            role: true,
            isActive: true,
            lockedUntil: true,
            failedLoginCount: true,
            tokenVersion: true,
            mustChangePassword: true,
            passwordHash: true,
          },
        }),
      );
      if (!target) throw new NotFoundException("account not found");
      // Own account: the admin route is not how anyone changes their own
      // password, so that the audit trail never says "someone reset it".
      if (actor.userId === target.id) {
        throw new ForbiddenException("use your own password screen to change your own password");
      }
      // An admin account is only reachable by the owner account itself. A
      // support person who could set an admin's password would be the admin.
      if (target.role === "ADMIN" && !this.isOwner(actor)) {
        throw new ForbiddenException("only the owner account can act on an admin account");
      }
      return target;
    }

    const target = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({
        where: { id },
        include: { role: { select: { key: true, nameAr: true, permissions: true } } },
      }),
    );
    if (!target) throw new NotFoundException("account not found");
    if (actor.staffId === target.id) {
      throw new ForbiddenException("use your own password screen to change your own password");
    }
    // Never more privilege than the actor holds, the same rule staff creation
    // already follows: a support account cannot reset a role that outranks it.
    const held = this.permissionsOf(actor);
    const excess = target.role.permissions.filter((permission) => !held.includes(permission as Permission));
    if (excess.length > 0) {
      throw new ForbiddenException("this account holds permissions you do not hold");
    }
    return target;
  }

  /** The platform must keep at least one person who can administer it. */
  private async assertNotLastAdmin(actor: AuthUser, kind: AccountKind, targetId: string, targetActive: boolean): Promise<void> {
    if (!targetActive) return;

    if (kind === "user") {
      const activeAdmins = await this.prisma.runAsPlatform((tx) =>
        tx.user.count({ where: { role: "ADMIN", isActive: true } }),
      );
      const targetIsAdmin = await this.prisma.runAsPlatform((tx) =>
        tx.user.findUnique({ where: { id: targetId }, select: { role: true } }),
      );
      if (targetIsAdmin?.role === "ADMIN" && activeAdmins <= 1) {
        throw new ForbiddenException("this is the last active admin account");
      }
      return;
    }

    // Staff: the equivalent is the last active account that can manage staff.
    const staff = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({
        where: { id: targetId },
        include: { role: { select: { permissions: true } } },
      }),
    );
    if (!staff || !staff.role.permissions.includes("STAFF_MANAGE")) return;
    const holders = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findMany({
        where: { isActive: true },
        include: { role: { select: { permissions: true } } },
      }),
    );
    const active = holders.filter((s) => s.role.permissions.includes("STAFF_MANAGE")).length;
    if (active <= 1) throw new ForbiddenException("this is the last active staff account that can manage staff");
  }

  private auditContext(actor: AuthUser, ip?: string) {
    return { ...auditActor(actor), ip };
  }

  /**
   * Sets the account's password. The account is flagged so the next sign-in
   * hands out a change ticket instead of a session: an admin reset must not
   * leave the resetter holding a working copy of someone's password.
   */
  async resetPassword(actor: AuthUser, kindInput: string, id: string, body: Record<string, unknown>, ip?: string) {
    const kind = this.assertKind(kindInput);
    const target = await this.loadTarget(actor, kind, id);
    await this.assertNotLastAdmin(actor, kind, id, target.isActive);

    const next = requirePassword(body.newPassword);
    if (verifyPassword(next, target.passwordHash)) {
      throw new BadRequestException("the new password must be different from the current one");
    }
    const passwordHash = hashPassword(next);
    const before = {
      isActive: target.isActive,
      mustChangePassword: target.mustChangePassword,
      isLocked: Boolean(target.lockedUntil && target.lockedUntil.getTime() > Date.now()),
      failedLoginCount: target.failedLoginCount,
    };

    let revoked = 0;
    if (kind === "user") {
      revoked = await this.prisma.runAsPlatform(async (tx) => {
        await tx.user.update({
          where: { id },
          data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
        });
        const sessions = await tx.refreshSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return sessions.count;
      });
    } else {
      revoked = await this.prisma.runAsPlatform(async (tx) => {
        await tx.staffAccount.update({
          where: { id },
          data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
        });
        const sessions = await tx.staffSession.updateMany({
          where: { staffId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return sessions.count;
      });
    }

    await this.audit.record({
      ...this.auditContext(actor, ip),
      action: kind === "user" ? "ACCOUNT_PASSWORD_RESET" : "STAFF_ACCOUNT_PASSWORD_RESET",
      entityType: kind === "user" ? "user" : "staff_account",
      entityId: id,
      before,
      // The password and its hash never enter the audit trail.
      after: { mustChangePassword: true, sessionsRevoked: revoked, tokenVersionBumped: true },
    });

    return { id, kind, mustChangePassword: true, sessionsRevoked: revoked };
  }

  /** Activates or deactivates an account; deactivation ends its sessions. */
  async setActive(actor: AuthUser, kindInput: string, id: string, body: Record<string, unknown>, ip?: string) {
    const kind = this.assertKind(kindInput);
    if (typeof body.isActive !== "boolean") throw new BadRequestException("isActive must be true or false");
    const isActive = body.isActive;

    const target = await this.loadTarget(actor, kind, id);
    if (!isActive) await this.assertNotLastAdmin(actor, kind, id, target.isActive);
    if (target.isActive === isActive) {
      return { id, kind, isActive, changed: false, sessionsRevoked: 0 };
    }

    let revoked = 0;
    if (kind === "user") {
      revoked = await this.prisma.runAsPlatform(async (tx) => {
        await tx.user.update({
          where: { id },
          data: {
            isActive,
            // Reactivating must not revive old tokens either.
            tokenVersion: isActive ? { increment: 1 } : undefined,
          },
        });
        if (isActive) return 0;
        const sessions = await tx.refreshSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return sessions.count;
      });
    } else {
      revoked = await this.prisma.runAsPlatform(async (tx) => {
        await tx.staffAccount.update({
          where: { id },
          data: {
            isActive,
            deactivatedAt: isActive ? null : new Date(),
            tokenVersion: isActive ? { increment: 1 } : undefined,
          },
        });
        if (isActive) return 0;
        const sessions = await tx.staffSession.updateMany({
          where: { staffId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return sessions.count;
      });
    }

    await this.audit.record({
      ...this.auditContext(actor, ip),
      action: isActive
        ? kind === "user" ? "ACCOUNT_ACTIVATED" : "STAFF_ACCOUNT_ACTIVATED"
        : kind === "user" ? "ACCOUNT_DEACTIVATED" : "STAFF_ACCOUNT_DEACTIVATED",
      entityType: kind === "user" ? "user" : "staff_account",
      entityId: id,
      before: { isActive: target.isActive },
      after: { isActive, sessionsRevoked: revoked },
    });

    return { id, kind, isActive, changed: true, sessionsRevoked: revoked };
  }

  /** Clears a lockout: the failed count goes back to zero as well. */
  async unlock(actor: AuthUser, kindInput: string, id: string, ip?: string) {
    const kind = this.assertKind(kindInput);
    const target = await this.loadTarget(actor, kind, id);

    const before = {
      lockedUntil: target.lockedUntil?.toISOString() ?? null,
      failedLoginCount: target.failedLoginCount,
    };

    if (kind === "user") {
      await this.prisma.runAsPlatform((tx) =>
        tx.user.update({ where: { id }, data: { lockedUntil: null, failedLoginCount: 0 } }),
      );
    } else {
      await this.prisma.runAsPlatform((tx) =>
        tx.staffAccount.update({ where: { id }, data: { lockedUntil: null, failedLoginCount: 0 } }),
      );
    }

    await this.audit.record({
      ...this.auditContext(actor, ip),
      action: kind === "user" ? "ACCOUNT_UNLOCKED" : "STAFF_ACCOUNT_UNLOCKED",
      entityType: kind === "user" ? "user" : "staff_account",
      entityId: id,
      before,
      after: { lockedUntil: null, failedLoginCount: 0 },
    });

    return { id, kind, unlocked: true };
  }

  /** One account, for the detail panel. Never includes a password or a hash. */
  async get(kindInput: string, id: string) {
    const kind = this.assertKind(kindInput);
    if (kind === "user") {
      const u = await this.prisma.runAsPlatform((tx) =>
        tx.user.findUnique({
          where: { id },
          select: {
            id: true, phone: true, fullName: true, role: true, isActive: true,
            lockedUntil: true, failedLoginCount: true, mustChangePassword: true,
            lastLoginAt: true, createdAt: true,
            merchantMembers: { select: { role: true, merchant: { select: { nameEn: true } } } },
          },
        }),
      );
      if (!u) throw new NotFoundException("account not found");
      return {
        kind,
        id: u.id,
        name: u.fullName,
        identifier: u.phone,
        role: u.role,
        isActive: u.isActive,
        isLocked: Boolean(u.lockedUntil && u.lockedUntil.getTime() > Date.now()),
        lockedUntil: u.lockedUntil?.toISOString() ?? null,
        failedLoginCount: u.failedLoginCount,
        mustChangePassword: u.mustChangePassword,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        merchant: u.merchantMembers[0]?.merchant.nameEn ?? null,
        merchantRole: u.merchantMembers[0]?.role ?? null,
      };
    }
    const s = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({ where: { id }, include: { role: { select: { key: true, nameAr: true } } } }),
    );
    if (!s) throw new NotFoundException("account not found");
    return {
      kind,
      id: s.id,
      name: s.fullName,
      identifier: s.email,
      role: s.role.key,
      roleNameAr: s.role.nameAr,
      isActive: s.isActive,
      isLocked: Boolean(s.lockedUntil && s.lockedUntil.getTime() > Date.now()),
      lockedUntil: s.lockedUntil?.toISOString() ?? null,
      failedLoginCount: s.failedLoginCount,
      mustChangePassword: s.mustChangePassword,
      lastLoginAt: s.lastLoginAt?.toISOString() ?? null,
    };
  }
}
