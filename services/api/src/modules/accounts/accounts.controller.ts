import { Body, Controller, Get, Ip, Param, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser, type AuthUser } from "../../common/context";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { AccountsService } from "./accounts.service";

/**
 * Account administration in the admin console.
 *
 * Reading needs ACCOUNTS_VIEW; every action needs ACCOUNTS_MANAGE. Both are
 * separate from FINANCE_VIEW, SETTLEMENTS_MANAGE and STAFF_MANAGE, so a support
 * role can help a locked-out merchant without seeing money or editing roles.
 */
@Controller("admin/accounts")
@UseGuards(PermissionsGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @RequirePermission("ACCOUNTS_VIEW")
  list(@Query("q") q?: string, @Query("kind") kind?: string) {
    return this.accounts.list({ q, kind });
  }

  @Get(":kind/:id")
  @RequirePermission("ACCOUNTS_VIEW")
  get(@Param("kind") kind: string, @Param("id") id: string) {
    return this.accounts.get(kind, id);
  }

  @Post(":kind/:id/password")
  @RequirePermission("ACCOUNTS_MANAGE")
  resetPassword(
    @CurrentUser() user: AuthUser,
    @Param("kind") kind: string,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @Ip() ip?: string,
  ) {
    return this.accounts.resetPassword(user, kind, id, body, ip);
  }

  @Post(":kind/:id/active")
  @RequirePermission("ACCOUNTS_MANAGE")
  setActive(
    @CurrentUser() user: AuthUser,
    @Param("kind") kind: string,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @Ip() ip?: string,
  ) {
    return this.accounts.setActive(user, kind, id, body, ip);
  }

  @Post(":kind/:id/unlock")
  @RequirePermission("ACCOUNTS_MANAGE")
  unlock(
    @CurrentUser() user: AuthUser,
    @Param("kind") kind: string,
    @Param("id") id: string,
    @Ip() ip?: string,
  ) {
    return this.accounts.unlock(user, kind, id, ip);
  }
}
