import { Controller, Get } from "@nestjs/common";
import { Public } from "../../common/context";
import { PrismaService } from "../../common/prisma.service";

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async health() {
    const started = Date.now();
    let database = "down";
    let governorates = 0;
    try {
      governorates = await this.prisma.runAsPlatform((tx) => tx.governorate.count());
      database = "up";
    } catch {
      database = "down";
    }
    return {
      status: database === "up" ? "ok" : "degraded",
      service: "gari-go-api",
      version: process.env.npm_package_version ?? "0.1.0",
      database,
      governorates,
      latencyMs: Date.now() - started,
      uptimeSeconds: Math.round(process.uptime()),
      redisRequired: false,
      time: new Date().toISOString(),
    };
  }
}
