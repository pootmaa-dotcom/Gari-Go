import { ApiClient } from "@gari-go/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export const api = new ApiClient({ baseUrl: API_URL });

export interface MerchantSummary {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  rating: number | null;
  deliveryFeeMinor: number;
}

export async function listMerchants(governorate = 19): Promise<MerchantSummary[]> {
  try {
    const data = await api.get<{ merchants: MerchantSummary[] }>("/catalog/merchants", { governorate });
    return data.merchants;
  } catch {
    // The storefront must render even when the API is down: show the empty
    // state instead of a 500 page.
    return [];
  }
}
