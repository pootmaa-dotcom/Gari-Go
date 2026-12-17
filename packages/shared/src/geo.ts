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

export const EGYPT_GOVERNORATES: readonly GovernorateSeed[] = [
  { code: 1, isoCode: "EG-C", nameEn: "Cairo", nameAr: "القاهرة", region: "LOWER" },
  { code: 2, isoCode: "EG-ALX", nameEn: "Alexandria", nameAr: "الإسكندرية", region: "LOWER" },
  { code: 3, isoCode: "EG-PTS", nameEn: "Port Said", nameAr: "بورسعيد", region: "CANAL" },
  { code: 4, isoCode: "EG-SUZ", nameEn: "Suez", nameAr: "السويس", region: "CANAL" },
  { code: 5, isoCode: "EG-DT", nameEn: "Damietta", nameAr: "دمياط", region: "LOWER" },
  { code: 6, isoCode: "EG-DK", nameEn: "Dakahlia", nameAr: "الدقهلية", region: "LOWER" },
  { code: 7, isoCode: "EG-SHR", nameEn: "Sharqia", nameAr: "الشرقية", region: "LOWER" },
  { code: 8, isoCode: "EG-KB", nameEn: "Qalyubia", nameAr: "القليوبية", region: "LOWER" },
  { code: 9, isoCode: "EG-KFS", nameEn: "Kafr El Sheikh", nameAr: "كفر الشيخ", region: "LOWER" },
  { code: 10, isoCode: "EG-GH", nameEn: "Gharbia", nameAr: "الغربية", region: "LOWER" },
  { code: 11, isoCode: "EG-MNF", nameEn: "Monufia", nameAr: "المنوفية", region: "LOWER" },
  { code: 12, isoCode: "EG-BH", nameEn: "Beheira", nameAr: "البحيرة", region: "LOWER" },
  { code: 13, isoCode: "EG-IS", nameEn: "Ismailia", nameAr: "الإسماعيلية", region: "CANAL" },
  { code: 14, isoCode: "EG-GZ", nameEn: "Giza", nameAr: "الجيزة", region: "LOWER" },
  { code: 15, isoCode: "EG-BNS", nameEn: "Beni Suef", nameAr: "بني سويف", region: "UPPER" },
  { code: 16, isoCode: "EG-FYM", nameEn: "Fayoum", nameAr: "الفيوم", region: "UPPER" },
  { code: 17, isoCode: "EG-MN", nameEn: "Minya", nameAr: "المنيا", region: "UPPER" },
  { code: 18, isoCode: "EG-AST", nameEn: "Asyut", nameAr: "أسيوط", region: "UPPER" },
  { code: 19, isoCode: "EG-SHG", nameEn: "Sohag", nameAr: "سوهاج", region: "UPPER" },
  { code: 20, isoCode: "EG-KN", nameEn: "Qena", nameAr: "قنا", region: "UPPER" },
  { code: 21, isoCode: "EG-ASN", nameEn: "Aswan", nameAr: "أسوان", region: "UPPER" },
  { code: 22, isoCode: "EG-LX", nameEn: "Luxor", nameAr: "الأقصر", region: "UPPER" },
  { code: 23, isoCode: "EG-BA", nameEn: "Red Sea", nameAr: "البحر الأحمر", region: "FRONTIER" },
  { code: 24, isoCode: "EG-WAD", nameEn: "New Valley", nameAr: "الوادي الجديد", region: "FRONTIER" },
  { code: 25, isoCode: "EG-MT", nameEn: "Matrouh", nameAr: "مطروح", region: "FRONTIER" },
  { code: 26, isoCode: "EG-SIN", nameEn: "North Sinai", nameAr: "شمال سيناء", region: "SINAI" },
  { code: 27, isoCode: "EG-JS", nameEn: "South Sinai", nameAr: "جنوب سيناء", region: "SINAI" },
] as const;

export const GOVERNORATE_COUNT = EGYPT_GOVERNORATES.length; // 27

export function governorateByCode(code: number): GovernorateSeed | undefined {
  return EGYPT_GOVERNORATES.find((g) => g.code === code);
}

/**
 * Administrative units are a tree, not fixed columns: a governorate contains
 * cities, a city contains markaz, a markaz contains districts/neighbourhoods.
 * Any depth is legal because the level is data (an enum column), not structure.
 */
export type AdminUnitLevel = "GOVERNORATE" | "CITY" | "MARKAZ" | "DISTRICT" | "NEIGHBORHOOD";

export const ADMIN_UNIT_LEVELS: readonly AdminUnitLevel[] = [
  "GOVERNORATE",
  "CITY",
  "MARKAZ",
  "DISTRICT",
  "NEIGHBORHOOD",
] as const;

export const ADMIN_UNIT_LEVEL_LABEL_AR: Record<AdminUnitLevel, string> = {
  GOVERNORATE: "محافظة",
  CITY: "مدينة",
  MARKAZ: "مركز",
  DISTRICT: "حي",
  NEIGHBORHOOD: "منطقة",
};

/** Legal parent level for each level; GOVERNORATE has no parent. */
export const ADMIN_UNIT_PARENT: Record<AdminUnitLevel, AdminUnitLevel | null> = {
  GOVERNORATE: null,
  CITY: "GOVERNORATE",
  MARKAZ: "GOVERNORATE",
  DISTRICT: "CITY",
  NEIGHBORHOOD: "DISTRICT",
};

export function isLegalParent(child: AdminUnitLevel, parent: AdminUnitLevel | null): boolean {
  return ADMIN_UNIT_PARENT[child] === parent;
}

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

export function boundingBoxOf(points: readonly GeoPoint[]): BoundingBox | null {
  if (points.length === 0) return null;
  let minLat = points[0]!.lat;
  let maxLat = minLat;
  let minLng = points[0]!.lng;
  let maxLng = minLng;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  return { minLat, minLng, maxLat, maxLng };
}

export function isInsideBox(box: BoundingBox, point: GeoPoint): boolean {
  return (
    point.lat >= box.minLat &&
    point.lat <= box.maxLat &&
    point.lng >= box.minLng &&
    point.lng <= box.maxLng
  );
}
