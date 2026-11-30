export const SELLER_PROFILE_FIELDS = [
  "sellerName",
  "operatorName",
  "sellerInn",
  "sellerOgrn",
  "sellerKpp",
  "sellerLegalAddress",
  "sellerPostalAddress",
  "sellerEmail",
  "sellerPhone",
  "sellerSupportEmail",
  "sellerSupportPhone",
  "sellerWorkingHours",
  "sellerRegion",
  "sellerOkved",
] as const;

export type SellerProfileField = (typeof SELLER_PROFILE_FIELDS)[number];
export type SellerProfileData = Record<SellerProfileField, string>;

const FIELD_LIMITS: Record<SellerProfileField, number> = {
  sellerName: 300,
  operatorName: 300,
  sellerInn: 12,
  sellerOgrn: 15,
  sellerKpp: 9,
  sellerLegalAddress: 1000,
  sellerPostalAddress: 1000,
  sellerEmail: 254,
  sellerPhone: 50,
  sellerSupportEmail: 254,
  sellerSupportPhone: 50,
  sellerWorkingHours: 300,
  sellerRegion: 200,
  sellerOkved: 600,
};

export function emptySellerProfile(): SellerProfileData {
  return Object.fromEntries(SELLER_PROFILE_FIELDS.map((field) => [field, ""])) as SellerProfileData;
}

export function validateSellerProfile(value: unknown): SellerProfileData | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const input = value as Record<string, unknown>;
  const data = emptySellerProfile();
  for (const field of SELLER_PROFILE_FIELDS) {
    const raw = input[field] ?? "";
    if (typeof raw !== "string") return null;
    const normalized = raw.trim();
    if (normalized.length > FIELD_LIMITS[field]) return null;
    data[field] = normalized;
  }

  for (const field of ["sellerEmail", "sellerSupportEmail"] as const) {
    const email = data[field];
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  }
  if (data.sellerInn && !/^\d{10}(?:\d{2})?$/.test(data.sellerInn)) return null;
  if (data.sellerOgrn && !/^\d{13}(?:\d{2})?$/.test(data.sellerOgrn)) return null;
  if (data.sellerKpp && !/^\d{9}$/.test(data.sellerKpp)) return null;

  return data;
}
