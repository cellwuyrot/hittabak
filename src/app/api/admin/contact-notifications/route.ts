import { adminDenied, authorizeAdmin } from "@/lib/adminAuthorization";
import { deliverContactNotification } from "@/lib/contactNotification";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const auth = await authorizeAdmin(request, "personal:write");
  if (!auth.ok) return adminDenied(auth);

  const pending = await prisma.contactMessage.findMany({
    where: { status: "mail-pending", retentionUntil: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  const result = await Promise.allSettled(pending.map(deliverContactNotification));
  const sent = result.filter((item) => item.status === "fulfilled" && item.value).length;
  return Response.json({ sent, remaining: await prisma.contactMessage.count({
    where: { status: "mail-pending", retentionUntil: { gt: new Date() } },
  }) });
}
