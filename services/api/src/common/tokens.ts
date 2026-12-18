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
    return decoded as unknown as AccessClaims;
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
