import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { decimal, money } from "../../common/serialize";

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async merchants(filter: { governorateCode?: number; search?: string }) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findMany({
        where: {
          status: "ACTIVE",
          ...(filter.governorateCode ? { governorate: { code: filter.governorateCode } } : {}),
          ...(filter.search
            ? {
                OR: [
                  { nameEn: { contains: filter.search, mode: "insensitive" } },
                  { nameAr: { contains: filter.search } },
                ],
              }
            : {}),
        },
        orderBy: [{ rating: "desc" }, { createdAt: "asc" }],
        take: 50,
        include: { deliveryZones: { include: { feeRules: true }, take: 1 } },
      }),
    );

    return rows.map((m) => {
      // Show the fee a normal basket pays: the band that starts at zero.
      const rules = m.deliveryZones[0]?.feeRules ?? [];
      const baseRule = rules.reduce<{ feeMinor: bigint; minOrderMinor: bigint } | null>(
        (best, r) => (best === null || r.minOrderMinor < best.minOrderMinor ? r : best),
        null,
      );
      const cheapest = baseRule?.feeMinor ?? null;
      return {
        id: m.id,
        slug: m.slug,
        nameEn: m.nameEn,
        nameAr: m.nameAr,
        status: m.status,
        rating: decimal(m.rating),
        ratingCount: m.ratingCount,
        logoUrl: m.logoUrl,
        deliveryFeeMinor: money(cheapest),
        minOrderMinor: 0,
      };
    });
  }

  /** Platform-wide category chips, with how many active products each holds. */
  async categories(governorateCode?: number) {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.category.findMany({
        where: {
          isActive: true,
          merchant: { status: "ACTIVE", ...(governorateCode ? { governorate: { code: governorateCode } } : {}) },
        },
        select: { nameAr: true, nameEn: true, _count: { select: { products: true } } },
      }),
    );
    const merged = new Map<string, { nameAr: string; nameEn: string; productCount: number }>();
    for (const row of rows) {
      const key = row.nameEn.toLowerCase();
      const current = merged.get(key);
      if (current) current.productCount += row._count.products;
      else merged.set(key, { nameAr: row.nameAr, nameEn: row.nameEn, productCount: row._count.products });
    }
    return [...merged.values()].sort((a, b) => b.productCount - a.productCount);
  }

  async merchantBySlug(slug: string) {
    const merchant = await this.prisma.runAsPlatform((tx) =>
      tx.merchant.findUnique({
        where: { slug },
        include: {
          categories: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
          products: {
            where: { isActive: true, status: "ACTIVE" },
            orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
            include: { optionGroups: { include: { options: { where: { isActive: true } } } } },
          },
          branches: { where: { isActive: true }, select: { id: true, nameEn: true, nameAr: true, prepTimeMinutes: true } },
        },
      }),
    );
    if (!merchant || merchant.status !== "ACTIVE") {
      throw new NotFoundException("merchant not found");
    }

    return {
      id: merchant.id,
      slug: merchant.slug,
      nameEn: merchant.nameEn,
      nameAr: merchant.nameAr,
      descriptionAr: merchant.descriptionAr,
      descriptionEn: merchant.descriptionEn,
      logoUrl: merchant.logoUrl,
      coverUrl: merchant.coverUrl,
      rating: decimal(merchant.rating),
      ratingCount: merchant.ratingCount,
      branches: merchant.branches,
      categories: merchant.categories.map((c) => ({ id: c.id, nameEn: c.nameEn, nameAr: c.nameAr })),
      products: merchant.products.map((p) => ({
        id: p.id,
        categoryId: p.categoryId,
        nameEn: p.nameEn,
        nameAr: p.nameAr,
        descriptionAr: p.descriptionAr,
        priceMinor: money(p.priceMinor),
        compareAtMinor: p.compareAtMinor === null ? null : money(p.compareAtMinor),
        currency: p.currency,
        imageUrl: p.imageUrl,
        inStock: !p.trackStock || p.stockQty > 0,
        optionGroups: p.optionGroups.map((g) => ({
          id: g.id,
          nameEn: g.nameEn,
          nameAr: g.nameAr,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          isRequired: g.isRequired,
          options: g.options.map((o) => ({
            id: o.id,
            nameEn: o.nameEn,
            nameAr: o.nameAr,
            priceDeltaMinor: money(o.priceDeltaMinor),
            isDefault: o.isDefault,
          })),
        })),
      })),
    };
  }
}
