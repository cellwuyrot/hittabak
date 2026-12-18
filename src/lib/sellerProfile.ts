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
  sellerRegion: string;
  sellerOkved: string;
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
  sellerRegion: "",
  sellerOkved: "",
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
  const businessDetails = await prisma.sellerProfileExtra.findUnique({
    where: { id: "default" },
    select: { sellerRegion: true, sellerOkved: true },
  });

  const profile = { ...EMPTY_PROFILE, ...settings, ...businessDetails };
  return {
    ...profile,
    operatorName: profile.operatorName || profile.sellerName,
    sellerEmail: profile.sellerEmail || "hittabak@hittabak.ru",
    sellerSupportEmail: profile.sellerSupportEmail || profile.sellerEmail || "hittabak@hittabak.ru",
    sellerWorkingHours: profile.sellerWorkingHours || "Приём заявок на сайте — круглосуточно. Связь менеджера: понедельник–пятница, 10:00–19:00 (МСК), кроме официальных праздничных дней.",
    sellerPhone: "",
    sellerSupportPhone: "",
  };
}
