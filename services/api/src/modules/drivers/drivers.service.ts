import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { OrdersService } from "../orders/orders.service";
import { PrismaService } from "../../common/prisma.service";
import { hashPassword } from "../../common/tokens";
import { iso, money } from "../../common/serialize";
import { requireEgyptianPhone, requireMinor, requirePassword, requireString } from "../../common/validation";

/**
 * Drivers and the delivery of cash-on-delivery orders.
 *
 * The one rule everything else hangs off: a driver's outstanding cash is what
 * they collected on delivered orders minus what they have handed in. It is
 * computed from the two records every time, never stored as a running guess.
 */
@Injectable()
export class DriversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  /**
   * The delivery is not the only thing that moves: the order has to follow it,
   * or the customer's tracking stops at "accepted" and the delivered order never
   * posts its ledger entries. The order state machine only allows one step at a
   * time, so this walks it forward to the target and no further.
   */
  private async advanceOrder(
    orderId: string,
    merchantId: string,
    target: "OUT_FOR_DELIVERY" | "DELIVERED",
    driverUserId: string,
  ) {
    const rank = ["AWAITING_MERCHANT", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"];
    const path = target === "OUT_FOR_DELIVERY"
      ? ["PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"]
      : ["PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"];
    for (const step of path) {
      const order = await this.prisma.runAsPlatform((tx) =>
        tx.order.findUnique({ where: { id: orderId }, select: { status: true } }),
      );
      if (!order) throw new NotFoundException("order not found");
      const current = rank.indexOf(order.status);
      if (current < 0 || current >= rank.indexOf(step)) continue;
      await this.orders.updateStatus(merchantId, orderId, step, driverUserId, "driver delivery", "DRIVER");
    }
  }

  async create(input: Record<string, unknown>) {
    const fullName = requireString(input.fullName, "fullName", { min: 2, max: 120 });
    const phone = requireEgyptianPhone(input.phone);
    const password = requirePassword(input.password);
    const governorateCode = Number(input.governorateCode);
    if (!Number.isInteger(governorateCode) || governorateCode < 1 || governorateCode > 27) {
      throw new BadRequestException("governorateCode must be between 1 and 27");
    }
    const adminUnitId = input.adminUnitId === undefined || input.adminUnitId === null ? null : String(input.adminUnitId);

    const governorate = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findUnique({ where: { code: governorateCode }, select: { id: true } }),
    );
    if (!governorate) throw new BadRequestException("governorate not found");
    if (adminUnitId) {
      const unit = await this.prisma.runAsPlatform((tx) => tx.adminUnit.findUnique({ where: { id: adminUnitId } }));
      if (!unit || unit.governorateId !== governorate.id) {
        throw new BadRequestException("that area is not in the chosen governorate");
      }
    }

    const existing = await this.prisma.runAsPlatform((tx) => tx.user.findUnique({ where: { phone } }));
    if (existing) throw new ConflictException("a user with this phone already exists");

    const driver = await this.prisma.runAsPlatform(async (tx) => {
      const user = await tx.user.create({
        data: { phone, fullName, passwordHash: hashPassword(password), role: "DRIVER", isPhoneVerified: true },
      });
      return tx.driver.create({
        data: { userId: user.id, governorateId: governorate.id, adminUnitId, isAvailable: true, isActive: true },
      });
    });

    return { id: driver.id, fullName, phone, governorateCode, adminUnitId, isActive: driver.isActive };
  }

  async list() {
    const drivers = await this.prisma.runAsPlatform((tx) =>
      tx.driver.findMany({
        include: {
          user: { select: { fullName: true, phone: true } },
          adminUnit: { select: { nameAr: true } },
          governorate: { select: { code: true, nameAr: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    );
    return Promise.all(
      drivers.map(async (driver) => {
        const outstanding = await this.outstanding(driver.id);
        return {
          id: driver.id,
          fullName: driver.user.fullName,
          phone: driver.user.phone,
          governorateCode: driver.governorate.code,
          governorate: driver.governorate.nameAr,
          area: driver.adminUnit?.nameAr ?? null,
          isActive: driver.isActive,
          cashHeldMinor: money(driver.cashHeldMinor),
          outstandingMinor: outstanding.outstandingMinor,
        };
      }),
    );
  }

  async setActive(driverId: string, isActive: boolean) {
    const driver = await this.prisma.runAsPlatform((tx) => tx.driver.findUnique({ where: { id: driverId } }));
    if (!driver) throw new NotFoundException("driver not found");
    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.driver.update({ where: { id: driverId }, data: { isActive, isAvailable: isActive ? driver.isAvailable : false } }),
    );
    return { id: updated.id, isActive: updated.isActive };
  }

  /** What this driver collected, what they handed in, and what is left. */
  async outstanding(driverId: string) {
    const [collected, cashIns] = await Promise.all([
      this.prisma.runAsPlatform((tx) =>
        tx.delivery.findMany({ where: { driverId, status: "DELIVERED" }, select: { cashCollectedMinor: true } }),
      ),
      this.prisma.runAsPlatform((tx) =>
        tx.driverCashIn.findMany({ where: { driverId }, select: { amountMinor: true } }),
      ),
    ]);
    const collectedMinor = collected.reduce((sum, row) => sum + Number(row.cashCollectedMinor), 0);
    const handedInMinor = cashIns.reduce((sum, row) => sum + Number(row.amountMinor), 0);
    return { collectedMinor, handedInMinor, outstandingMinor: collectedMinor - handedInMinor };
  }

  async recordCashIn(driverId: string, input: Record<string, unknown>, actor: string | null) {
    const amountMinor = Number(requireMinor(input.amountMinor, "amountMinor"));
    const note = input.note === undefined || input.note === null ? null : requireString(input.note, "note", { max: 300 });
    if (amountMinor <= 0) throw new BadRequestException("a cash hand-in must be a positive amount");

    const before = await this.outstanding(driverId);
    if (amountMinor > before.outstandingMinor) {
      throw new BadRequestException(
        `the driver only owes ${before.outstandingMinor} piastres, so ${amountMinor} cannot be handed in`,
      );
    }

    const created = await this.prisma.runAsPlatform(async (tx) => {
      const row = await tx.driverCashIn.create({ data: { driverId, amountMinor: BigInt(amountMinor), note, recordedBy: actor } });
      await tx.driver.update({ where: { id: driverId }, data: { cashHeldMinor: { decrement: BigInt(amountMinor) } } });
      return row;
    });
    const after = await this.outstanding(driverId);
    return { id: created.id, amountMinor, outstandingMinor: after.outstandingMinor };
  }

  /** Assign an accepted order to an active driver, once. */
  async assign(orderId: string, driverId: string, actor: string | null) {
    const [order, driver] = await Promise.all([
      this.prisma.runAsPlatform((tx) => tx.order.findUnique({ where: { id: orderId }, include: { delivery: true } })),
      this.prisma.runAsPlatform((tx) => tx.driver.findUnique({ where: { id: driverId } })),
    ]);
    if (!order) throw new NotFoundException("order not found");
    if (!driver) throw new NotFoundException("driver not found");
    if (!driver.isActive) throw new BadRequestException("that driver is deactivated");
    if (!["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"].includes(order.status)) {
      throw new BadRequestException(`an order that is ${order.status} cannot be assigned`);
    }
    if (order.delivery && order.delivery.driverId) {
      throw new ConflictException("this order already has a driver");
    }

    const delivery = await this.prisma.runAsPlatform(async (tx) => {
      if (order.delivery) {
        return tx.delivery.update({
          where: { id: order.delivery.id },
          data: { driverId, status: "ASSIGNED", assignedAt: new Date() },
        });
      }
      return tx.delivery.create({
        data: { orderId, driverId, status: "ASSIGNED", assignedAt: new Date(), cashCollectedMinor: 0n },
      });
    });
    void actor;
    return { orderId, driverId: delivery.driverId, status: delivery.status };
  }

  /** The driver's own list: what they have to do, and nothing else. */
  async myDeliveries(driverUserId: string) {
    const driver = await this.prisma.runAsPlatform((tx) => tx.driver.findUnique({ where: { userId: driverUserId } }));
    if (!driver) throw new NotFoundException("driver profile not found");
    if (!driver.isActive) throw new ForbiddenException("this driver account is deactivated");
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.delivery.findMany({
        where: { driverId: driver.id, status: { in: ["ASSIGNED", "PICKED_UP"] } },
        include: {
          order: {
            select: {
              id: true,
              code: true,
              totalMinor: true,
              paymentMethod: true,
              customerNote: true,
              address: { select: { street: true, building: true, floor: true, apartment: true, phone: true, adminUnit: { select: { nameAr: true } } } },
            },
          },
        },
        orderBy: { assignedAt: "asc" },
      }),
    );
    const cash = await this.outstanding(driver.id);
    return {
      driver: { id: driver.id, isActive: driver.isActive },
      outstandingMinor: cash.outstandingMinor,
      deliveries: rows.map((row) => ({
        orderId: row.order.id,
        code: row.order.code,
        status: row.status,
        amountToCollectMinor: money(row.order.totalMinor),
        paymentMethod: row.order.paymentMethod,
        note: row.order.customerNote,
        address: `${row.order.address.adminUnit.nameAr} - ${row.order.address.street} ${row.order.address.building ?? ""}`.trim(),
        customerPhone: row.order.address.phone,
      })),
    };
  }

  async pickup(driverUserId: string, orderId: string) {
    const { delivery } = await this.driverDelivery(driverUserId, orderId);
    if (delivery.status !== "ASSIGNED") throw new BadRequestException(`this delivery is ${delivery.status}, not waiting for pickup`);
    const updated = await this.prisma.runAsPlatform((tx) =>
      tx.delivery.update({ where: { id: delivery.id }, data: { status: "PICKED_UP", pickedUpAt: new Date() } }),
    );
    const order = await this.prisma.runAsPlatform((tx) =>
      tx.order.findUnique({ where: { id: orderId }, select: { merchantId: true } }),
    );
    if (order) await this.advanceOrder(orderId, order.merchantId, "OUT_FOR_DELIVERY", driverUserId);
    return { orderId, status: updated.status };
  }

  async deliver(driverUserId: string, orderId: string) {
    const { delivery, driver } = await this.driverDelivery(driverUserId, orderId);
    if (delivery.status === "DELIVERED") throw new ConflictException("this order was already marked delivered");
    if (delivery.status !== "PICKED_UP") throw new BadRequestException("an order cannot be delivered before it is picked up");

    const order = await this.prisma.runAsPlatform((tx) => tx.order.findUnique({ where: { id: orderId } }));
    if (!order) throw new NotFoundException("order not found");

    const cash = order.paymentMethod === "CASH_ON_DELIVERY" ? order.totalMinor : 0n;
    const updated = await this.prisma.runAsPlatform(async (tx) => {
      const row = await tx.delivery.update({
        where: { id: delivery.id },
        data: { status: "DELIVERED", deliveredAt: new Date(), cashCollectedMinor: cash },
      });
      if (cash > 0n) {
        await tx.driver.update({ where: { id: driver.id }, data: { cashHeldMinor: { increment: cash } } });
      }
      return row;
    });
    await this.advanceOrder(orderId, order.merchantId, "DELIVERED", driverUserId);
    const after = await this.outstanding(driver.id);
    return { orderId, status: updated.status, cashCollectedMinor: money(updated.cashCollectedMinor), outstandingMinor: after.outstandingMinor };
  }

  private async driverDelivery(driverUserId: string, orderId: string) {
    const driver = await this.prisma.runAsPlatform((tx) => tx.driver.findUnique({ where: { userId: driverUserId } }));
    if (!driver) throw new NotFoundException("driver profile not found");
    if (!driver.isActive) throw new BadRequestException("this driver account is deactivated");
    const delivery = await this.prisma.runAsPlatform((tx) =>
      tx.delivery.findUnique({ where: { orderId } }),
    );
    if (!delivery) throw new NotFoundException("this order has no delivery");
    if (delivery.driverId !== driver.id) throw new BadRequestException("this delivery is not yours");
    return { delivery, driver };
  }
}
