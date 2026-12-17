import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { decimal } from "../../common/serialize";

export interface AdminUnitNode {
  id: string;
  level: string;
  nameEn: string;
  nameAr: string;
  parentId: string | null;
  isOpen?: boolean;
  centroid?: { lat: number; lng: number } | null;
  children: AdminUnitNode[];
}

@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Admin-only route: every governorate, hidden or not. Customers never reach
   * this; their list is /geo/locations, which filters on visibility.
   */
  async governorates() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    );
    return rows.map((g) => ({
      code: g.code,
      isoCode: g.isoCode,
      nameEn: g.nameEn,
      nameAr: g.nameAr,
      region: g.region,
    }));
  }

  /** Public picker: only what the owner has made visible, and never archived. */
  async locations() {
    const governorates = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findMany({
        where: { isVisible: true, isActive: true, archivedAt: null },
        orderBy: { code: "asc" },
      }),
    );
    const result = [];
    for (const governorate of governorates) {
      const units = await this.prisma.runAsPlatform((tx) =>
        tx.adminUnit.findMany({
          where: { governorateId: governorate.id, isVisible: true, archivedAt: null },
          orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { nameAr: "asc" }],
        }),
      );
      const byId = new Map<string, AdminUnitNode>();
      for (const unit of units) {
        byId.set(unit.id, {
          id: unit.id,
          level: unit.level,
          nameEn: unit.nameEn,
          nameAr: unit.nameAr,
          parentId: unit.parentId,
          isOpen: unit.isOpen,
          children: [],
        } as AdminUnitNode);
      }
      const roots: AdminUnitNode[] = [];
      for (const node of byId.values()) {
        if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children.push(node);
        else roots.push(node);
      }
      result.push({
        code: governorate.code,
        nameAr: governorate.nameAr,
        nameEn: governorate.nameEn,
        isOpen: governorate.isOpen,
        units: roots,
      });
    }
    return result;
  }

  /** Admin view: everything, including hidden and archived nodes. */
  async adminTree() {
    const governorates = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findMany({ orderBy: { code: "asc" } }),
    );
    const units = await this.prisma.runAsPlatform((tx) =>
      tx.adminUnit.findMany({ orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { nameAr: "asc" }] }),
    );
    return {
      governorates: governorates.map((g) => ({
        id: g.id,
        code: g.code,
        nameAr: g.nameAr,
        nameEn: g.nameEn,
        isVisible: g.isVisible,
        isOpen: g.isOpen,
        archived: g.archivedAt !== null,
        units: units
          .filter((u) => u.governorateId === g.id)
          .map((u) => ({
            id: u.id,
            parentId: u.parentId,
            level: u.level,
            nameAr: u.nameAr,
            nameEn: u.nameEn,
            sortOrder: u.sortOrder,
            isVisible: u.isVisible,
            isOpen: u.isOpen,
            archived: u.archivedAt !== null,
          })),
      })),
    };
  }

  async createUnit(input: {
    governorateCode: number;
    parentId: string | null;
    level: string;
    nameAr: string;
    nameEn: string;
    isVisible: boolean;
    isOpen: boolean;
  }) {
    const governorate = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findUnique({ where: { code: input.governorateCode } }),
    );
    if (!governorate) throw new NotFoundException("governorate not found");
    return this.prisma.runAsPlatform(async (tx) => {
      const slug = `${input.nameEn.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now()
        .toString()
        .slice(-4)}`;
      return tx.adminUnit.create({
        data: {
          governorateId: governorate.id,
          parentId: input.parentId,
          level: input.level as never,
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          slug,
          path: `/${governorate.code}/${slug}`,
          isVisible: input.isVisible,
          isOpen: input.isOpen,
        },
      });
    });
  }

  async updateUnit(
    id: string,
    input: {
      nameAr?: string;
      nameEn?: string;
      sortOrder?: number;
      isVisible?: boolean;
      isOpen?: boolean;
      archived?: boolean;
    },
  ) {
    return this.prisma.runAsPlatform(async (tx) => {
      const unit = await tx.adminUnit.findUnique({ where: { id } });
      if (!unit) throw new NotFoundException("unit not found");
      return tx.adminUnit.update({
        where: { id },
        data: {
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          sortOrder: input.sortOrder,
          isVisible: input.isVisible,
          isOpen: input.isOpen,
          archivedAt: input.archived === undefined ? undefined : input.archived ? new Date() : null,
        },
      });
    });
  }

  async updateGovernorate(code: number, input: { isVisible?: boolean; isOpen?: boolean }) {
    return this.prisma.runAsPlatform(async (tx) => {
      const governorate = await tx.governorate.findUnique({ where: { code } });
      if (!governorate) throw new NotFoundException("governorate not found");
      return tx.governorate.update({ where: { code }, data: input });
    });
  }

  /**
   * Is this address inside an area that is visible, open and not archived, at
   * every level? Order creation refuses anything else.
   */
  async assertDeliverable(adminUnitId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    // The governorate's own switches come first: a hidden or closed governorate
    // refuses every order inside it, whatever the neighborhoods say.
    const governorate = await this.prisma.runAsPlatform((tx) =>
      tx.adminUnit.findUnique({
        where: { id: adminUnitId },
        select: { governorate: { select: { isVisible: true, isOpen: true, archivedAt: true } } },
      }),
    );
    const gov = governorate?.governorate;
    if (!gov) return { ok: false, reason: "المنطقة غير معروفة" };
    if (gov.archivedAt) return { ok: false, reason: "هذه المحافظة لم تعد متاحة" };
    if (!gov.isVisible) return { ok: false, reason: "هذه المحافظة غير متاحة للطلب حاليًا" };
    if (!gov.isOpen) return { ok: false, reason: "الطلب مقفول مؤقتًا في محافظتك" };

    let currentId: string | null = adminUnitId;
    for (let depth = 0; depth < 6 && currentId; depth += 1) {
      const unit: { id: string; parentId: string | null; isVisible: boolean; isOpen: boolean; archivedAt: Date | null } | null =
        await this.prisma.runAsPlatform((tx) =>
          tx.adminUnit.findUnique({
            where: { id: currentId as string },
            select: { id: true, parentId: true, isVisible: true, isOpen: true, archivedAt: true },
          }),
        );
      if (!unit) return { ok: false, reason: "المنطقة غير معروفة" };
      if (unit.archivedAt) return { ok: false, reason: "هذه المنطقة لم تعد متاحة" };
      if (!unit.isVisible) return { ok: false, reason: "هذه المنطقة غير متاحة للطلب حاليًا" };
      if (!unit.isOpen) return { ok: false, reason: "الطلب مقفول مؤقتًا في منطقتك" };
      currentId = unit.parentId;
    }
    return { ok: true };
  }

  async unitsForGovernorate(code: number): Promise<AdminUnitNode[]> {
    const governorate = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findUnique({ where: { code } }),
    );
    if (!governorate) throw new NotFoundException(`governorate ${code} not found`);

    const units = await this.prisma.runAsPlatform((tx) =>
      tx.adminUnit.findMany({
        where: { governorateId: governorate.id, isActive: true },
        orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { nameEn: "asc" }],
      }),
    );

    const byId = new Map<string, AdminUnitNode>();
    for (const u of units) {
      byId.set(u.id, {
        id: u.id,
        level: u.level,
        nameEn: u.nameEn,
        nameAr: u.nameAr,
        parentId: u.parentId,
        centroid:
          u.centroidLat !== null && u.centroidLng !== null
            ? { lat: decimal(u.centroidLat) ?? 0, lng: decimal(u.centroidLng) ?? 0 }
            : null,
        children: [],
      });
    }
    const roots: AdminUnitNode[] = [];
    for (const node of byId.values()) {
      if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children.push(node);
      else roots.push(node);
    }
    return roots;
  }
}
