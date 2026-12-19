import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { SetMetadata } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import type { AuthUser } from "./context";
import type { Permission } from "./permissions";

export const PERMISSIONS_KEY = "required_permissions";
export const RequirePermission = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Server-side permission check for the admin console.
 *
 * The owner account (role ADMIN) holds every permission and cannot be edited
 * here. A staff account's permissions are read from the database on every
 * request, so changing a role takes effect immediately, without a restart and
 * without waiting for a token to expire.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const user = context.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException();

    if (user.role === "ADMIN") return true;

    if (!user.staffId) throw new ForbiddenException("admin access required");

    const staff = await this.prisma.runAsPlatform((tx) =>
      tx.staffAccount.findUnique({
        where: { id: user.staffId as string },
        include: { role: { select: { permissions: true } } },
      }),
    );
    if (!staff || !staff.isActive) throw new ForbiddenException("staff account is not active");

    (user as AuthUser & { permissions?: string[] }).permissions = staff.role.permissions;

    if (!required || required.length === 0) return true;
    const granted = staff.role.permissions as string[];
    const missing = required.filter((permission) => !granted.includes(permission));
    if (missing.length > 0) {
      throw new ForbiddenException(`missing permission: ${missing.join(", ")}`);
    }
    return true;
  }
}
