/**
 * The 27 governorates of Egypt.
 *
 * This list is the SEED for the governorates table, not the source of truth at
 * runtime. Cities, markaz (centres), districts, neighbourhoods and delivery
 * zones are rows in the database and are added through the admin console, with
 * no schema change. See docs/06-geo.md.
 */
export interface GovernorateSeed {
    /** 1..27, stable, used in URLs and reporting */
    code: number;
    /** ISO 3166-2:EG subdivision code */
    isoCode: string;
    nameEn: string;
    nameAr: string;
    /** Lower Egypt / Upper Egypt / Frontier / Canal, used for delivery grouping */
    region: "LOWER" | "UPPER" | "CANAL" | "SINAI" | "FRONTIER";
}
export declare const EGYPT_GOVERNORATES: readonly GovernorateSeed[];
export declare const GOVERNORATE_COUNT: number;
export declare function governorateByCode(code: number): GovernorateSeed | undefined;
/**
 * Administrative units are a tree, not fixed columns: a governorate contains
 * cities, a city contains markaz, a markaz contains districts/neighbourhoods.
 * Any depth is legal because the level is data (an enum column), not structure.
 */
export type AdminUnitLevel = "GOVERNORATE" | "CITY" | "MARKAZ" | "DISTRICT" | "NEIGHBORHOOD";
export declare const ADMIN_UNIT_LEVELS: readonly AdminUnitLevel[];
export declare const ADMIN_UNIT_LEVEL_LABEL_AR: Record<AdminUnitLevel, string>;
/** Legal parent level for each level; GOVERNORATE has no parent. */
export declare const ADMIN_UNIT_PARENT: Record<AdminUnitLevel, AdminUnitLevel | null>;
export declare function isLegalParent(child: AdminUnitLevel, parent: AdminUnitLevel | null): boolean;
/** A delivery zone is addressed by an administrative unit or by a polygon. */
export interface GeoPoint {
    lat: number;
    lng: number;
}
export interface BoundingBox {
    minLat: number;
    minLng: number;
    maxLat: number;
    maxLng: number;
}
export declare function boundingBoxOf(points: readonly GeoPoint[]): BoundingBox | null;
export declare function isInsideBox(box: BoundingBox, point: GeoPoint): boolean;
//# sourceMappingURL=geo.d.ts.map