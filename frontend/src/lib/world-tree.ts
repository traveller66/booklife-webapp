import type { EntrySummary } from './world-entries';

/**
 * The shape of a world: its entries as a tree, from the flat list the API
 * gives. Pure, so every rule is checked in plain Node.
 *
 * Siblings are ordered by name (then id, so the order never wobbles). An
 * entry whose parent is not in the list is shown at the top, and a loop,
 * which the database refuses (V6), could never hang the page: every walk
 * here keeps track of where it has been.
 */

export interface TreeNode {
  entry: EntrySummary;
  children: TreeNode[];
}

/** One line of the tree, flattened for a list or a <select>, with how deep it sits. */
export interface TreeLine {
  entry: EntrySummary;
  depth: number;
}

const byName = (a: EntrySummary, b: EntrySummary) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);

export function buildTree(entries: EntrySummary[]): TreeNode[] {
  const ids = new Set(entries.map((entry) => entry.id));
  const childrenOf = new Map<string | null, EntrySummary[]>();
  for (const entry of entries) {
    const parent = entry.parentId !== null && ids.has(entry.parentId) ? entry.parentId : null;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), entry]);
  }
  const placed = new Set<string>();
  const grow = (entry: EntrySummary): TreeNode => {
    placed.add(entry.id);
    const children = (childrenOf.get(entry.id) ?? []).filter((child) => !placed.has(child.id));
    return { entry, children: children.sort(byName).map(grow) };
  };
  const roots = [...(childrenOf.get(null) ?? [])].sort(byName).map(grow);
  // Anything never reached from the top sits in a loop; show it at the top rather than lose it.
  const stranded = entries.filter((entry) => !placed.has(entry.id)).sort(byName);
  for (const entry of stranded) if (!placed.has(entry.id)) roots.push(grow(entry));
  return roots;
}

/** The tree, depth first, as lines with their depth (0 at the top). */
export function flatten(tree: TreeNode[], depth = 0): TreeLine[] {
  return tree.flatMap((node) => [{ entry: node.entry, depth }, ...flatten(node.children, depth + 1)]);
}

/** The ids of everything inside an entry, however deep (not the entry itself). */
export function descendantsOf(entries: EntrySummary[], id: string): Set<string> {
  const found = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const entry of entries) {
      if (entry.parentId === current && entry.id !== id && !found.has(entry.id)) {
        found.add(entry.id);
        queue.push(entry.id);
      }
    }
  }
  return found;
}

/**
 * Where an entry may move: the top of the world, or any entry that is not
 * itself and not inside it. The same rule the database holds, so the form
 * never offers a move it would refuse.
 */
export function possibleParents(entries: EntrySummary[], id: string): TreeLine[] {
  const barred = descendantsOf(entries, id);
  barred.add(id);
  return flatten(buildTree(entries)).filter((line) => !barred.has(line.entry.id));
}

/** The entries an entry sits inside, outermost first; empty at the top. */
export function pathTo(entries: EntrySummary[], id: string): EntrySummary[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const path: EntrySummary[] = [];
  const seen = new Set<string>([id]);
  let parentId = byId.get(id)?.parentId ?? null;
  while (parentId !== null && !seen.has(parentId)) {
    const parent = byId.get(parentId);
    if (!parent) break;
    path.unshift(parent);
    seen.add(parentId);
    parentId = parent.parentId;
  }
  return path;
}
