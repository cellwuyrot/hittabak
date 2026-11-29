import { prisma } from "@/lib/prisma";
import { buildCategoryTreeWithCounts } from "@/lib/categoryTree";

export async function GET() {
  const [rows, productCounts] = await Promise.all([
    prisma.category.findMany({
      select: { id: true, name: true, slug: true, icon: true, order: true, parentId: true },
      orderBy: [{ order: "asc" }, { name: "asc" }],
    }),
    prisma.product.groupBy({ by: ["categoryId"], _count: { _all: true } }),
  ]);
  const directCounts = new Map(productCounts.map((item) => [item.categoryId, item._count._all]));
  const tree = buildCategoryTreeWithCounts(rows, directCounts);
  const withLegacyCount = (nodes: typeof tree): unknown[] => nodes.map((node) => ({
    ...node,
    _count: { products: node.productCount },
    children: withLegacyCount(node.children),
  }));
  return Response.json(withLegacyCount(tree));
}
