import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC, ROLES, type AuthUser } from "./context";
import { TokenService } from "./tokens";
import { PrismaService } from "./prisma.service";
import { ACCESS_COOKIE, csrfSatisfied, parseCookies } from "./cookies";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header = req.headers?.authorization;
    const bearer = typeof header === "string" && header.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
    const cookieToken = bearer ? null : parseCookies(req.headers?.cookie)[ACCESS_COOKIE] ?? null;
    const raw = bearer ?? cookieToken;
    if (!raw) throw new UnauthorizedException("missing bearer token");

    // A cookie is sent by the browser on its own, so a state-changing request
    // that relies on it must also prove it read the CSRF token.
    if (cookieToken && !["GET", "HEAD", "OPTIONS"].includes(String(req.method ?? "GET")) && !csrfSatisfied(req)) {
      throw new ForbiddenException("missing or invalid CSRF token");
    }
    try {
      const claims = this.tokens.verifyAccess(raw);

      // The token carries the account's version at the moment it was issued.
      // Changing a password bumps the stored version, so every token issued
      // before that stops working on the very next request instead of waiting
      // out its lifetime.
      if (claims.typ === "staff") {
        const staff = await this.prisma.runAsPlatform((tx) =>
          tx.staffAccount.findUnique({ where: { id: claims.sub }, select: { tokenVersion: true, isActive: true } }),
        );
        if (!staff || !staff.isActive) throw new Error("staff account is not active");
        if ((claims.tv ?? 0) !== staff.tokenVersion) throw new Error("session has been revoked");
      } else {
        const account = await this.prisma.runAsPlatform((tx) =>
          tx.user.findUnique({ where: { id: claims.sub }, select: { tokenVersion: true, isActive: true } }),
        );
        if (!account || !account.isActive) throw new Error("account is not active");
        if ((claims.tv ?? 0) !== account.tokenVersion) throw new Error("session has been revoked");
      }

      req.user = {
        userId: claims.sub,
        role: claims.role,
        phone: claims.phone ?? "",
        merchantIds: claims.merchants ?? [],
        ...(claims.typ === "staff" ? { staffId: claims.sub, email: claims.email } : {}),
      } satisfies AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException("invalid or expired token");
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const user = context.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException();
    if (!required.includes(user.role)) throw new ForbiddenException("role not allowed");
    return true;
  }
}

/**
 * Resolves which merchant the request acts for and proves the user belongs to
 * it. The merchant id comes from the X-Merchant-Id header; a user with exactly
 * one membership may omit it. Membership is checked against the database on
 * every request, not trusted from the token, so removing a staff member takes
 * effect immediately.
 */
@Injectable()
export class MerchantContextGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = req.user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException();

    const headerValue = req.headers["x-merchant-id"];
    const requested = typeof headerValue === "string" ? headerValue : undefined;

    if (requested) {
      const membership = await this.prisma.runAsPlatform((tx) =>
        tx.merchantMember.findFirst({
          where: { userId: user.userId, merchantId: requested, isActive: true },
          include: { merchant: { select: { status: true } } },
        }),
      );
      if (!membership) throw new ForbiddenException("not a member of this merchant");
      if (membership.merchant.status !== "ACTIVE") {
        throw new ForbiddenException("merchant is not active");
      }
      req.merchantId = requested;
      req.merchantRole = membership.role;
      return true;
    }

    const memberships = await this.prisma.runAsPlatform((tx) =>
      tx.merchantMember.findMany({
        where: { userId: user.userId, isActive: true, merchant: { status: "ACTIVE" } },
        select: { merchantId: true, role: true },
      }),
    );
    if (memberships.length === 0) throw new ForbiddenException("no active merchant membership");
    if (memberships.length > 1) {
      throw new ForbiddenException("X-Merchant-Id header is required for users in several merchants");
    }
    req.merchantId = memberships[0]!.merchantId;
    req.merchantRole = memberships[0]!.role;
    return true;
  }
}
