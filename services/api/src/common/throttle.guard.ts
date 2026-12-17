import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from "@nestjs/common";

/**
 * Per-IP throttle for the endpoints that cost something: login, register and
 * order creation. In-process and therefore per-instance; a multi-instance
 * deployment needs the same counters in Redis, which is why the limit lives in
 * one guard rather than scattered through controllers.
 */
const LIMITS: Array<{ pattern: RegExp; windowMs: number; max: number }> = [
  { pattern: /\/auth\/(login|register|refresh)$/, windowMs: 5 * 60_000, max: 20 },
  { pattern: /\/orders$/, windowMs: 60_000, max: 10 },
  { pattern: /\/webhooks\//, windowMs: 60_000, max: 120 },
];

@Injectable()
export class ThrottleGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const url = String(req.url ?? "");
    const rule = LIMITS.find((r) => r.pattern.test(url));
    if (!rule) return true;

    const key = `${req.ip ?? "unknown"}:${rule.pattern.source}`;
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < rule.windowMs);
    recent.push(now);
    this.hits.set(key, recent);

    // Keep the map from growing without bound.
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.every((t) => now - t > 600_000)) this.hits.delete(k);
    }

    if (recent.length > rule.max) {
      throw new HttpException("too many requests", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
