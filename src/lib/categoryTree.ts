export type CategoryTreeRow = {
  id: string;
  name: string;
  slug: string;
  icon?: string;
  order?: number;
  parentId: string | null;
};

export type CategoryTreeNode<T extends CategoryTreeRow = CategoryTreeRow> = T & {
  productCount: number;
  children: CategoryTreeNode<T>[];
};

/**
 * Builds a sorted category tree and calculates product totals for each node,
 * including every descendant. `directCounts` must contain products assigned
 * directly to each category; no product is counted more than once.
 */
export function buildCategoryTreeWithCounts<T extends CategoryTreeRow>(
  rows: T[],
  directCounts: Map<string, number>,
): CategoryTreeNode<T>[] {
  const nodes = new Map<string, CategoryTreeNode<T>>();
  for (const row of rows) {
    nodes.set(row.id, {
      ...row,
      productCount: Math.max(0, directCounts.get(row.id) || 0),
      children: [],
    });
  }

  const roots: CategoryTreeNode<T>[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id)!;
    const parent = row.parentId ? nodes.get(row.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sortTree = (items: CategoryTreeNode<T>[]) => {
    items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "ru"));
    for (const item of items) sortTree(item.children);
  };

  // Keep malformed legacy/imported cycles visible in the admin/public tree.
  // The API rejects new cycles; this fallback prevents old corrupt components
  // from disappearing just because they have no natural root.
  const reachable = new Set<string>();
  const markReachable = (items: CategoryTreeNode<T>[]) => {
    for (const item of items) {
      if (reachable.has(item.id)) continue;
      reachable.add(item.id);
      markReachable(item.children);
    }
  };
  markReachable(roots);
  for (const row of rows) {
    const node = nodes.get(row.id)!;
    if (reachable.has(node.id)) continue;
    const parent = row.parentId ? nodes.get(row.parentId) : undefined;
    if (parent) parent.children = parent.children.filter((child) => child.id !== node.id);
    node.parentId = null;
    roots.push(node);
    markReachable([node]);
  }
  sortTree(roots);

  const countSubtree = (node: CategoryTreeNode<T>, ancestors: Set<string>): number => {
    // Guard against malformed cyclic data imported outside the admin API.
    if (ancestors.has(node.id)) return node.productCount;
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(node.id);
    let total = Math.max(0, directCounts.get(node.id) || 0);
    for (const child of node.children) total += countSubtree(child, nextAncestors);
    node.productCount = total;
    return total;
  };
  for (const root of roots) countSubtree(root, new Set());

  return roots;
}

export function flattenCategoryTree<T extends CategoryTreeRow>(
  roots: CategoryTreeNode<T>[],
): CategoryTreeNode<T>[] {
  const result: CategoryTreeNode<T>[] = [];
  const visit = (nodes: CategoryTreeNode<T>[]) => {
    for (const node of nodes) {
      result.push(node);
      visit(node.children);
    }
  };
  visit(roots);
  return result;
}
