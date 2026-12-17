import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { money, iso } from "../../common/serialize";
import { requireEnum, requireInt, requireMinor, requireString } from "../../common/validation";

@Injectable()
export class MerchantService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(merchantId: string) {
    const merchant = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.merchant.findFirst({
        where: { id: merchantId },
        include: { branches: true, members: { include: { user: { select: { fullName: true, phone: true } } } } },
      }),
    );
    if (!merchant) throw new NotFoundException("merchant not found");
    return {
      id: merchant.id,
      slug: merchant.slug,
      nameEn: merchant.nameEn,
      nameAr: merchant.nameAr,
      status: merchant.status,
      commissionBps: merchant.defaultCommissionBps,
      branches: merchant.branches.map((b) => ({ id: b.id, nameEn: b.nameEn, nameAr: b.nameAr, isActive: b.isActive })),
      team: merchant.members.map((m) => ({
        userId: m.userId,
        name: m.user.fullName,
        phone: m.user.phone,
        role: m.role,
        isActive: m.isActive,
      })),
      createdAt: iso(merchant.createdAt),
    };
  }

  async products(merchantId: string) {
    const products = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.product.findMany({
        where: { merchantId },
        orderBy: [{ createdAt: "desc" }],
        include: { category: { select: { nameEn: true, nameAr: true } } },
      }),
    );
    return products.map((p) => ({
      id: p.id,
      sku: p.sku,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      priceMinor: money(p.priceMinor),
      status: p.status,
      isActive: p.isActive,
      stockQty: p.stockQty,
      trackStock: p.trackStock,
      categoryNameEn: p.category?.nameEn ?? null,
      categoryNameAr: p.category?.nameAr ?? null,
    }));
  }

  async createProduct(merchantId: string, body: Record<string, unknown>) {
    const nameEn = requireString(body.nameEn, "nameEn", { max: 200 });
    const nameAr = requireString(body.nameAr, "nameAr", { max: 200 });
    const priceMinor = requireMinor(body.priceMinor, "priceMinor");
    const status = requireEnum(body.status ?? "DRAFT", "status", ["DRAFT", "ACTIVE", "ARCHIVED"] as const);
    const stockQty = body.stockQty === undefined ? 0 : requireInt(body.stockQty, "stockQty", { min: 0 });
    const sku = body.sku === undefined ? null : requireString(body.sku, "sku", { max: 60 });

    const created = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.product.create({
        data: {
          merchantId,
          sku,
          nameEn,
          nameAr,
          priceMinor,
          status,
          trackStock: body.trackStock === true,
          stockQty,
        },
      }),
    );
    return { id: created.id, nameEn: created.nameEn, priceMinor: money(created.priceMinor), status: created.status };
  }

  async updateProduct(merchantId: string, productId: string, body: Record<string, unknown>) {
    return this.prisma.runAsMerchant(merchantId, async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, merchantId } });
      if (!product) throw new NotFoundException("product not found");

      const data: Record<string, unknown> = {};
      if (body.nameEn !== undefined) data.nameEn = requireString(body.nameEn, "nameEn", { max: 200 });
      if (body.nameAr !== undefined) data.nameAr = requireString(body.nameAr, "nameAr", { max: 200 });
      if (body.priceMinor !== undefined) data.priceMinor = requireMinor(body.priceMinor, "priceMinor");
      if (body.status !== undefined) {
        data.status = requireEnum(body.status, "status", ["DRAFT", "ACTIVE", "ARCHIVED"] as const);
      }
      if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
      if (body.stockQty !== undefined) data.stockQty = requireInt(body.stockQty, "stockQty", { min: 0 });
      if (Object.keys(data).length === 0) throw new BadRequestException("nothing to update");

      const updated = await tx.product.update({ where: { id: product.id }, data });
      return { id: updated.id, nameEn: updated.nameEn, priceMinor: money(updated.priceMinor), status: updated.status };
    });
  }
}
