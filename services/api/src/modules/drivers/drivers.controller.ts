import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { CurrentUser, Roles, auditActor, type AuthUser } from "../../common/context";
import { RolesGuard } from "../../common/guards";
import { PermissionsGuard, RequirePermission } from "../../common/permissions.guard";
import { AuditService } from "../../common/audit.service";
import { DriversService } from "./drivers.service";

/** The owner's side: create drivers, switch them off, assign work, take cash. */
@Controller("admin")
@UseGuards(PermissionsGuard)
export class AdminDriversController {
  constructor(
    private readonly drivers: DriversService,
    private readonly audit: AuditService,
  ) {}

  @Get("drivers")
  @RequirePermission("ORDERS_VIEW")
  list() {
    return this.drivers.list();
  }

  @Post("drivers")
  @RequirePermission("ORDERS_MANAGE")
  async create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const created = await this.drivers.create(body);
    await this.audit.record({
      ...auditActor(user),
      action: "DRIVER_CREATED",
      entityType: "driver",
      entityId: created.id,
      after: { fullName: created.fullName, governorateCode: created.governorateCode },
    });
    return created;
  }

  @Patch("drivers/:id")
  @RequirePermission("ORDERS_MANAGE")
  async setActive(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const updated = await this.drivers.setActive(id, body.isActive === true);
    await this.audit.record({
      ...auditActor(user),
      action: updated.isActive ? "DRIVER_ACTIVATED" : "DRIVER_DEACTIVATED",
      entityType: "driver",
      entityId: id,
    });
    return updated;
  }

  @Post("orders/:id/assign")
  @RequirePermission("ORDERS_MANAGE")
  async assign(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const driverId = String(body.driverId ?? "");
    const result = await this.drivers.assign(id, driverId, user.staffId ?? user.userId);
    await this.audit.record({
      ...auditActor(user),
      action: "DELIVERY_ASSIGNED",
      entityType: "order",
      entityId: id,
      after: { driverId },
    });
    return result;
  }

  @Post("drivers/:id/cash-in")
  @RequirePermission("SETTLEMENTS_MANAGE")
  async cashIn(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const result = await this.drivers.recordCashIn(id, body, user.staffId ?? user.userId);
    await this.audit.record({
      ...auditActor(user),
      action: "DRIVER_CASH_IN",
      entityType: "driver",
      entityId: id,
      after: { amountMinor: result.amountMinor, outstandingMinor: result.outstandingMinor },
    });
    return result;
  }
}

/** The driver's own screen: their deliveries and the two actions. */
@Controller("driver")
@UseGuards(RolesGuard)
@Roles("DRIVER", "ADMIN")
export class DriverController {
  constructor(private readonly drivers: DriversService) {}

  @Get("deliveries")
  deliveries(@CurrentUser() user: AuthUser) {
    return this.drivers.myDeliveries(user.userId);
  }

  @Post("deliveries/:orderId/pickup")
  pickup(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string) {
    return this.drivers.pickup(user.userId, orderId);
  }

  @Post("deliveries/:orderId/deliver")
  deliver(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string) {
    return this.drivers.deliver(user.userId, orderId);
  }
}
