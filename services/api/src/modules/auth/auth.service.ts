import { BadRequestException, NotFoundException, ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { AuditService } from "../../common/audit.service";
import { PrismaService } from "../../common/prisma.service";
import { hashPassword, TokenService, verifyPassword } from "../../common/tokens";
import { requireEgyptianPhone, requirePassword, requireString } from "../../common/validation";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; fullName: string; role: string; phone: string; merchantIds: string[] };
}

/**
 * What sign-in returns when the account's password was set by someone else:
 * no session, only a ticket that can choose a new password.
 */
export interface PasswordChangeRequired {
  mustChangePassword: true;
  changeToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async register(input: { phone: unknown; fullName: unknown; password: unknown }): Promise<TokenPair> {
    const phone = requireEgyptianPhone(input.phone);
    const fullName = requireString(input.fullName, "fullName", { min: 2, max: 120 });
    const password = requirePassword(input.password);

    const existing = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { phone } }));
    if (existing) throw new ConflictException("an account with this phone already exists");

    const user = await this.prisma.runAsPlatform((tx) =>
      tx.user.create({
        data: { phone, fullName, passwordHash: hashPassword(password), role: "CUSTOMER" },
      }),
    );
    return this.issue(user.id);
  }

  async login(input: { phone: unknown; password: unknown }): Promise<TokenPair | PasswordChangeRequired> {
    const phone = requireEgyptianPhone(input.phone);
    const password = requireString(input.password, "password", { max: 128 });

    const user = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { phone } }));

    // Lockout: five wrong passwords lock the account for fifteen minutes, and
    // the check happens before the password is even compared.
    if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.audit.record({
        action: "LOGIN_LOCKED",
        entityType: "user",
        entityId: user.id,
        after: { phone, lockedUntil: user.lockedUntil.toISOString() },
      });
      throw new HttpException("too many failed attempts, try again later", HttpStatus.TOO_MANY_REQUESTS);
    }

    // Same error for unknown phone and wrong password: do not leak which
    // numbers have accounts.
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      if (user) {
        const failed = user.failedLoginCount + 1;
        await this.prisma.runAsPlatform((tx) =>
          tx.user.update({
            where: { id: user.id },
            data: {
              failedLoginCount: failed,
              lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
            },
          }),
        );
      }
      await this.audit.record({
        action: "LOGIN_FAILED",
        entityType: "user",
        entityId: user?.id ?? null,
        after: { phone },
      });
      throw new UnauthorizedException("phone or password is incorrect");
    }

    await this.prisma.runAsPlatform((tx) =>
      tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
      }),
    );
    await this.audit.record({ action: "LOGIN_SUCCEEDED", entityType: "user", entityId: user.id, after: { phone } });

    // Someone else set this password (support, an admin). The right answer is a
    // ticket that can only change it, never a session: otherwise the person who
    // set it keeps a working copy of the account's password.
    if (user.mustChangePassword) {
      await this.audit.record({
        action: "LOGIN_PASSWORD_CHANGE_REQUIRED",
        entityType: "user",
        entityId: user.id,
        after: { phone },
      });
      return { mustChangePassword: true, changeToken: this.tokens.signPasswordChange({ sub: user.id }) };
    }

    return this.issue(user.id);
  }

  /**
   * Changing a password ends every other session for that account. The access
   * tokens already issued stay valid until they expire (15 minutes); the refresh
   * tokens, which are what keeps a session alive, all die immediately.
   */
  async changePassword(userId: string, input: { currentPassword: unknown; newPassword: unknown }) {
    const current = requireString(input.currentPassword, "currentPassword", { max: 128 });
    const next = requirePassword(input.newPassword);

    const user = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { id: userId } }));
    if (!user) throw new UnauthorizedException();
    if (!verifyPassword(current, user.passwordHash)) {
      await this.audit.record({ action: "PASSWORD_CHANGE_FAILED", entityType: "user", entityId: userId });
      throw new UnauthorizedException("current password is incorrect");
    }
    if (verifyPassword(next, user.passwordHash)) {
      throw new BadRequestException("the new password must be different from the current one");
    }

    await this.prisma.runAsPlatform(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        // Bumping the version invalidates every access token issued before now,
        // so the old session ends immediately rather than when the token expires.
        data: { passwordHash: hashPassword(next), tokenVersion: { increment: 1 }, mustChangePassword: false },
      });
      await tx.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.audit.record({ action: "PASSWORD_CHANGED", entityType: "user", entityId: userId });
    return { changed: true, otherSessionsRevoked: true };
  }

  /**
   * The forced change that follows an admin reset. The caller holds only the
   * change ticket from sign-in, so there is no current password to prove: the
   * ticket is the proof. It ends every session and hands back a real session so
   * the person does not sign in twice.
   */
  async forcedPasswordChange(input: { changeToken: unknown; newPassword: unknown }): Promise<TokenPair> {
    const ticket = requireString(input.changeToken, "changeToken", { max: 4000 });
    const next = requirePassword(input.newPassword);

    let claims: { sub: string; staff: boolean };
    try {
      claims = this.tokens.verifyPasswordChange(ticket);
    } catch {
      throw new UnauthorizedException("this password change link has expired, sign in again");
    }
    if (claims.staff) throw new UnauthorizedException("this password change link is not for a user account");

    const user = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { id: claims.sub } }));
    if (!user || !user.isActive) throw new UnauthorizedException("account is not active");
    if (verifyPassword(next, user.passwordHash)) {
      throw new BadRequestException("choose a password different from the one you were given");
    }

    await this.prisma.runAsPlatform(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: hashPassword(next), tokenVersion: { increment: 1 }, mustChangePassword: false },
      });
      await tx.refreshSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await this.audit.record({ action: "PASSWORD_CHANGED_AFTER_RESET", entityType: "user", entityId: user.id });
    return this.issue(user.id);
  }

  async refresh(refreshToken: unknown): Promise<TokenPair> {
    if (typeof refreshToken !== "string" || refreshToken.length < 20) {
      throw new UnauthorizedException("invalid refresh token");
    }
    const hash = this.tokens.hashRefreshToken(refreshToken);
    const session = await this.prisma.runAsPlatform((tx) =>
      tx.refreshSession.findUnique({ where: { tokenHash: hash } }),
    );
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("refresh token is expired or revoked");
    }
    // An admin reset must not be survivable by an old refresh token either.
    const owner = await this.prisma.runAsPlatform((tx) =>
      tx.user.findUnique({ where: { id: session.userId }, select: { mustChangePassword: true, isActive: true } }),
    );
    if (!owner || !owner.isActive) throw new UnauthorizedException("account is not active");
    if (owner.mustChangePassword) {
      await this.prisma.runAsPlatform((tx) =>
        tx.refreshSession.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      );
      throw new UnauthorizedException("a new password is required before signing in");
    }
    // Rotation: the old token dies with the new one.
    await this.prisma.runAsPlatform((tx) =>
      tx.refreshSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } }),
    );
    return this.issue(session.userId);
  }

  async profile(userId: string) {
    const user = await this.prisma.runAsPlatform((tx) =>
      tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          phone: true,
          email: true,
          fullName: true,
          role: true,
          createdAt: true,
          merchantMembers: {
            where: { isActive: true },
            select: { merchantId: true, role: true, merchant: { select: { nameEn: true, nameAr: true, status: true } } },
          },
        },
      }),
    );
    if (!user) throw new UnauthorizedException("user not found");
    return user;
  }

  /** Addresses belong to the customer, so they are read in customer scope. */
  /**
   * A customer's delivery address. The area is validated against the geography
   * table, and the first address a customer adds becomes their default, because
   * checkout needs one and an address nobody can order to is not much use.
   */
  async createAddress(userId: string, input: Record<string, unknown>) {
    const adminUnitId = requireString(input.adminUnitId, "adminUnitId", { max: 40 });
    const street = requireString(input.street, "street", { min: 2, max: 200 });
    const label = input.label === undefined || input.label === null || input.label === ""
      ? "المنزل"
      : requireString(input.label, "label", { max: 60 });
    const building = input.building === undefined || input.building === null || input.building === ""
      ? null
      : requireString(input.building, "building", { max: 40 });
    const floor = input.floor === undefined || input.floor === null || input.floor === ""
      ? null
      : requireString(input.floor, "floor", { max: 20 });
    const apartment = input.apartment === undefined || input.apartment === null || input.apartment === ""
      ? null
      : requireString(input.apartment, "apartment", { max: 20 });
    const landmark = input.landmark === undefined || input.landmark === null || input.landmark === ""
      ? null
      : requireString(input.landmark, "landmark", { max: 200 });

    const customer = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { id: userId } }));
    if (!customer) throw new NotFoundException("customer not found");
    const phone = input.phone === undefined || input.phone === null || input.phone === ""
      ? customer.phone
      : requireEgyptianPhone(input.phone);

    const unit = await this.prisma.runAsPlatform((tx) => tx.adminUnit.findUnique({ where: { id: adminUnitId } }));
    if (!unit || unit.archivedAt) throw new BadRequestException("that area is not available for delivery");

    const created = await this.prisma.runAsCustomer(userId, async (tx) => {
      const existing = await tx.address.count({ where: { customerId: userId } });
      return tx.address.create({
        data: {
          customerId: userId,
          adminUnitId,
          label,
          street,
          building,
          floor,
          apartment,
          landmark,
          phone,
          isDefault: existing === 0,
        },
      });
    });
    return { id: created.id, label: created.label, street: created.street, isDefault: created.isDefault };
  }

  async addresses(userId: string) {
    const rows = await this.prisma.runAsCustomer(userId, (tx) =>
      tx.address.findMany({
        where: { customerId: userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        include: { adminUnit: { select: { nameEn: true, nameAr: true, level: true } } },
      }),
    );
    return rows.map((a) => ({
      id: a.id,
      label: a.label,
      street: a.street,
      building: a.building,
      floor: a.floor,
      apartment: a.apartment,
      phone: a.phone,
      isDefault: a.isDefault,
      area: { nameEn: a.adminUnit.nameEn, nameAr: a.adminUnit.nameAr, level: a.adminUnit.level },
    }));
  }

  private async issue(userId: string): Promise<TokenPair> {
    const user = await this.prisma.runAsPlatform((tx) =>
      tx.user.findUnique({
        where: { id: userId },
        include: { merchantMembers: { where: { isActive: true }, select: { merchantId: true } } },
      }),
    );
    if (!user) throw new UnauthorizedException("user not found");

    const merchantIds = user.merchantMembers.map((m) => m.merchantId);
    const accessToken = this.tokens.signAccess({
      sub: user.id,
      role: user.role,
      phone: user.phone,
      merchants: merchantIds,
      tv: user.tokenVersion,
    });
    const refresh = this.tokens.newRefreshToken();
    await this.prisma.runAsPlatform((tx) =>
      tx.refreshSession.create({
        data: { userId: user.id, tokenHash: refresh.hash, expiresAt: refresh.expiresAt },
      }),
    );

    return {
      accessToken,
      refreshToken: refresh.token,
      expiresIn: Number(process.env.JWT_ACCESS_TTL ?? 900),
      user: {
        id: user.id,
        fullName: user.fullName,
        role: user.role,
        phone: user.phone,
        merchantIds,
      },
    };
  }
}
