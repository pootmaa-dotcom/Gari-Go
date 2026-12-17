import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";

export interface AuthUser {
  userId: string;
  role: string;
  phone: string;
  /** merchants this user belongs to, resolved at login */
  merchantIds: string[];
  /** set when the caller is a staff account in the admin console */
  staffId?: string;
  email?: string;
  permissions?: string[];
}

export const IS_PUBLIC = "is_public";
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = "roles";
export const Roles = (...roles: string[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest();
  return req.user as AuthUser;
});

export interface RequestWithUser {
  user?: AuthUser;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  method: string;
  url: string;
}

/**
 * Who performed an admin action, taken from the verified token only. Request
 * bodies are never consulted, so an actor cannot be forged by the caller.
 */
export function auditActor(user: AuthUser): {
  actorId: string | null;
  actorStaffId: string | null;
  actorEmail: string | null;
} {
  // A staff account has no users row, so the owner column stays empty for
  // staff: putting a staff id there breaks the foreign key and the audit row is
  // silently lost, which is how every staff action ended up attributed to a
  // generic label.
  return {
    actorId: user.staffId ? null : user.userId,
    actorStaffId: user.staffId ?? null,
    actorEmail: user.email ?? null,
  };
}
