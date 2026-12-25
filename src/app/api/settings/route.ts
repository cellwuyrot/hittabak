import { getSiteSettings } from "@/lib/siteSettings";

export async function GET() {
  const settings = await getSiteSettings();

  return Response.json({
    managerTelegram: settings.managerTelegram,
    disableUserEmailVerification: settings.disableUserEmailVerification,
    disableCheckoutEmailVerification: settings.disableCheckoutEmailVerification,
  });
}
