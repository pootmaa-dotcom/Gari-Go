import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Injectable } from "@nestjs/common";
import jwt from "jsonwebtoken";

export interface AccessClaims {
  sub: string;
  role: string;
  phone?: string;
  merchants?: string[];
  /** bumped on password change; a token with an older number stops working */
  tv?: number;
  /** "staff" for admin-console staff accounts, absent for everyone else */
  typ?: "staff";
  email?: string;
}

@Injectable()
export class TokenService {
  private readonly accessSecret = process.env.JWT_ACCESS_SECRET ?? "dev-only-change-me";
  private readonly refreshSecret = process.env.JWT_REFRESH_SECRET ?? "dev-only-change-me-too";
  private readonly accessTtl = Number(process.env.JWT_ACCESS_TTL ?? 900);
  private readonly refreshTtl = Number(process.env.JWT_REFRESH_TTL ?? 2592000);

  signAccess(claims: AccessClaims): string {
    return jwt.sign(claims, this.accessSecret, { expiresIn: this.accessTtl, issuer: "gari-go" });
  }

  verifyAccess(token: string): AccessClaims {
    const decoded = jwt.verify(token, this.accessSecret, { issuer: "gari-go" });
    if (typeof decoded === "string") throw new Error("malformed token");
    // A password-change ticket is signed with the same secret but is not a
    // session: it must never be accepted as one.
    if ((decoded as { aud?: unknown }).aud) throw new Error("not an access token");
    return decoded as unknown as AccessClaims;
  }

  /**
   * A ten-minute ticket that authorises exactly one thing: choosing a new
   * password. Sign-in hands this out instead of a session when the account's
   * password was set by someone else, so the holder can do nothing until they
   * pick their own.
   */
  signPasswordChange(subject: { sub: string; staff?: boolean }): string {
    return jwt.sign(
      { sub: subject.sub, staff: subject.staff === true },
      this.accessSecret,
      { expiresIn: 600, issuer: "gari-go", audience: "password-change" },
    );
  }

  verifyPasswordChange(token: string): { sub: string; staff: boolean } {
    const decoded = jwt.verify(token, this.accessSecret, { issuer: "gari-go", audience: "password-change" });
    if (typeof decoded === "string" || typeof decoded.sub !== "string") throw new Error("malformed ticket");
    return { sub: decoded.sub, staff: (decoded as { staff?: unknown }).staff === true };
  }

  /** Refresh tokens are opaque random strings; only their hash is stored. */
  newRefreshToken(): { token: string; hash: string; expiresAt: Date } {
    const token = randomBytes(48).toString("base64url");
    return {
      token,
      hash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + this.refreshTtl * 1000),
    };
  }

  hashRefreshToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${key}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}
