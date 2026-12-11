import { prisma } from "@/lib/prisma";

export async function getMailSettings() {
  return prisma.mailSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}
