import { prisma } from "@/lib/prisma";

export interface SellerProfile {
  sellerName: string;
  operatorName: string;
  sellerInn: string;
  sellerOgrn: string;
  sellerKpp: string;
  sellerLegalAddress: string;
  sellerPostalAddress: string;
  sellerEmail: string;
  sellerPhone: string;
  sellerSupportEmail: string;
  sellerSupportPhone: string;
  sellerWorkingHours: string;
}

const EMPTY_PROFILE: SellerProfile = {
  sellerName: "",
  operatorName: "",
  sellerInn: "",
  sellerOgrn: "",
  sellerKpp: "",
  sellerLegalAddress: "",
  sellerPostalAddress: "",
  sellerEmail: "",
  sellerPhone: "",
  sellerSupportEmail: "",
  sellerSupportPhone: "",
  sellerWorkingHours: "",
};

export async function getSellerProfile(): Promise<SellerProfile> {
  const settings = await prisma.sellerProfile.findUnique({
    where: { id: "default" },
    select: {
      sellerName: true,
      operatorName: true,
      sellerInn: true,
      sellerOgrn: true,
      sellerKpp: true,
      sellerLegalAddress: true,
      sellerPostalAddress: true,
      sellerEmail: true,
      sellerPhone: true,
      sellerSupportEmail: true,
      sellerSupportPhone: true,
      sellerWorkingHours: true,
    },
  });

  const profile = { ...EMPTY_PROFILE, ...settings };
  return {
    ...profile,
    sellerName: profile.sellerName || process.env.LEGAL_ENTITY_NAME?.trim() || "",
    operatorName: profile.operatorName || profile.sellerName || process.env.LEGAL_ENTITY_NAME?.trim() || "",
    sellerSupportEmail: profile.sellerSupportEmail || process.env.PUBLIC_SUPPORT_EMAIL?.trim() || "",
    sellerSupportPhone: profile.sellerSupportPhone || process.env.PUBLIC_SUPPORT_PHONE?.trim() || "",
  };
}
