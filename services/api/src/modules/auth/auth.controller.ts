import { Body, Controller, Get, HttpCode, Post, Res } from "@nestjs/common";
import type { Response } from "express";
import { clearSessionCookies, setSessionCookies } from "../../common/cookies";
import { CurrentUser, Public, type AuthUser } from "../../common/context";
import { AuthService } from "./auth.service";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("register")
  async register(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.register({ phone: body.phone, fullName: body.fullName, password: body.password });
    setSessionCookies(res, tokens);
    return tokens;
  }

  @Public()
  @Post("login")
  async login(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.login({ phone: body.phone, password: body.password });
    // A forced password change has no session to put in a cookie yet.
    if (!("mustChangePassword" in tokens)) setSessionCookies(res, tokens);
    return tokens;
  }

  /**
   * The change that follows an admin reset. Public because the caller has no
   * session by design: the ticket from sign-in is the credential.
   */
  @Public()
  @Post("password/forced")
  async forcedPasswordChange(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.forcedPasswordChange({
      changeToken: body.changeToken,
      newPassword: body.newPassword,
    });
    setSessionCookies(res, tokens);
    return tokens;
  }

  // Not public: changing a password requires the account's own session.
  @Post("password")
  changePassword(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.auth.changePassword(user.userId, {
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

  // Public on purpose: the whole point of a refresh token is that it is the
  // credential, presented when the access token is already gone. Requiring a
  // bearer here made every refresh fail with 401, so a client could never get
  // past the access token's 15 minutes.
  @Public()
  @Post("refresh")
  refresh(@Body() body: Record<string, unknown>) {
    return this.auth.refresh(body.refreshToken);
  }

  @Get("me/addresses")
  addresses(@CurrentUser() user: AuthUser) {
    return this.auth.addresses(user.userId);
  }

  /** Without an address a customer cannot check out at all, so this is not optional. */
  @Post("me/addresses")
  @HttpCode(201)
  createAddress(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.auth.createAddress(user.userId, body);
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.userId);
  }
}
