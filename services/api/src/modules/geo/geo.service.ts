import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { decimal } from "../../common/serialize";

export interface AdminUnitNode {
  id: string;
  level: string;
  nameEn: string;
  nameAr: string;
  parentId: string | null;
  centroid: { lat: number; lng: number } | null;
  children: AdminUnitNode[];
}

@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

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
