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
