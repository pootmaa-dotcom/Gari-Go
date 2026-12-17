import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "./prisma.service";

/**
 * One place for "who did what to which row". Sensitive actions call this in the
 * same request as the change; the row is the record a support person reads when
 * a merchant disputes something.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: {
    actorId?: string | null;
    actorStaffId?: string | null;
    actorEmail?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
    ip?: string;
  }): Promise<void> {
    try {
      await this.prisma.runAsPlatform((tx) =>
        tx.adminAuditLog.create({
          data: {
            actorId: input.actorId ?? null,
            actorStaffId: input.actorStaffId ?? null,
            actorEmail: input.actorEmail ?? null,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId ?? null,
            before: (input.before ?? null) as never,
            after: (input.after ?? null) as never,
            ip: input.ip ?? null,
          },
        }),
      );
    } catch (error) {
      // An audit failure must never swallow the business action that succeeded,
      // but it must be loud.
      this.logger.error(`audit write failed for ${input.action}: ${String(error)}`);
    }
  }
}
