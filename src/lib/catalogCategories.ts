import { prisma } from "@/lib/prisma";

export type CategoryNode = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  order: number;
  parentId: string | null;
};

const DEVICE_ROOT_NAMES = ["устройства", "нагреватели табака", "девайсы"];
const STICK_ROOT_NAMES = ["стики", "стики для нагревателей"];

function normalized(value: string) {
  return value.trim().toLocaleLowerCase("ru");
}

export function isDeviceRoot(name: string) {
  return DEVICE_ROOT_NAMES.includes(normalized(name));
}

export function isStickRoot(name: string) {
  return STICK_ROOT_NAMES.includes(normalized(name));
}

export function buildChildrenMap(categories: CategoryNode[]) {
  const children = new Map<string | null, CategoryNode[]>();
  for (const category of categories) {
    const list = children.get(category.parentId) || [];
    list.push(category);
    children.set(category.parentId, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ru"));
  }
  return children;
}

export function getDescendantIds(rootId: string, categories: CategoryNode[]) {
  const children = buildChildrenMap(categories);
  const ids: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    ids.push(id);
    for (const child of children.get(id) || []) visit(child.id);
  };
  visit(rootId);
  return ids;
}

export function getCategoryPathNodes(categoryId: string, categories: CategoryNode[]) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const path: CategoryNode[] = [];
  const seen = new Set<string>();
  let current = byId.get(categoryId);
  while (current && !seen.has(current.id)) {
    path.unshift(current);
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export function getCategoryHref(categoryId: string, categories: CategoryNode[]) {
  const path = getCategoryPathNodes(categoryId, categories);
  return `/catalog/${path.map((item) => item.slug).join("/")}`;
}

export function findCatalogRoot(categories: CategoryNode[], type: "device" | "stick") {
  const canonicalSlug = type === "device" ? "nagrevateli-tabaka" : "stiki-dlya-nagrevatelej";
  return categories.find((category) => !category.parentId && category.slug === canonicalSlug)
    || categories.find((category) =>
    !category.parentId && (type === "device" ? isDeviceRoot(category.name) : isStickRoot(category.name)),
  );
}

export async function loadAllCategories(): Promise<CategoryNode[]> {
  return prisma.category.findMany({
    select: { id: true, name: true, slug: true, icon: true, order: true, parentId: true },
    orderBy: [{ order: "asc" }, { name: "asc" }],
  });
}

export function classificationFromPath(path: CategoryNode[]) {
  const root = path[0];
  const isCanonicalDeviceTree = Boolean(root && (root.slug === "nagrevateli-tabaka" || isDeviceRoot(root.name)));
  const isCanonicalStickTree = Boolean(root && (root.slug === "stiki-dlya-nagrevatelej" || isStickRoot(root.name)));
  const isCanonicalTree = isCanonicalDeviceTree || isCanonicalStickTree;
  return {
    productType: isCanonicalDeviceTree ? "device" : isCanonicalStickTree ? "stick" : "",
    // Only category roots that explicitly represent a device/stick catalog
    // have a predictable brand → model → color hierarchy. Other trees (e.g.
    // standalone brand roots) must not be copied into Product.brand.
    brand: isCanonicalTree ? (path[1]?.slug === "stiki-terea" ? "NEXE Plus" : path[1]?.name || "") : "",
    model: isCanonicalTree ? path[2]?.name || "" : "",
    color: isCanonicalTree && path[3]?.name !== "Без цвета" ? path[3]?.name || "" : "",
  };
}

// The retired roots remain in storage to preserve IDs and existing links.
export const LEGACY_CATEGORY_TARGETS: Record<string, string> = {
  "sistemy-nagrevaniya-tabaka": "glo-prime",
  "ustrojstva-dlya-nagreva-tabaka": "mok-sensio",
  "stiki-dlya-nagreva-tabaka": "sentic",
};

export function getLegacyCategoryTarget(category: CategoryNode, categories: CategoryNode[]) {
  const targetSlug = LEGACY_CATEGORY_TARGETS[category.slug];
  return targetSlug ? categories.find((candidate) => candidate.slug === targetSlug) : undefined;
}

export function getNoColorCategoryParent(category: CategoryNode, categories: CategoryNode[]) {
  if (!category.parentId || normalized(category.name) !== "без цвета" ||
      !/^bez-cveta(?:-\d+)?$/.test(category.slug)) return undefined;
  if (categories.some((item) => item.parentId === category.parentId && item.id !== category.id)) {
    return undefined;
  }
  return categories.find((item) => item.id === category.parentId);
}

export function productCategoryError(path: CategoryNode[], categories: CategoryNode[]): string | null {
  if (!path.length) return "Категория не найдена";
  if (Object.prototype.hasOwnProperty.call(LEGACY_CATEGORY_TARGETS, path[0].slug)) {
    return "Выберите категорию в основном дереве каталога";
  }
  const derived = classificationFromPath(path);
  if (derived.productType && path.length === 1) return "Выберите бренд или модель, а не корневую категорию";
  if (derived.productType === "device" && path.length === 2 &&
      categories.some((category) => category.parentId === path[1].id)) {
    return "Выберите конкретную модель устройства";
  }
  return null;
}
