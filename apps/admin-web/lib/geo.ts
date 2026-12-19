export interface AdminUnitRow {
  id: string;
  parentId: string | null;
  level: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  isVisible: boolean;
  isOpen: boolean;
  archived: boolean;
}

export interface AdminGovernorateRow {
  id: string;
  code: number;
  nameAr: string;
  nameEn: string;
  isVisible: boolean;
  isOpen: boolean;
  archived: boolean;
  units: AdminUnitRow[];
}

export const LEVEL_AR: Record<string, string> = {
  MARKAZ: "مركز / قسم",
  CITY: "مدينة",
  DISTRICT: "قسم",
  NEIGHBORHOOD: "حي / منطقة",
};
