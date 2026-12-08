/**
 * initiative-order.ts — the roadmap's curated initiative order, from the
 * `extra` fields the operator (or an agent) maintains:
 *
 *  - `next`: a linked-list pointer to the initiative that follows. Chains
 *    are walked from their heads (initiatives nobody points to), heads
 *    ordered most-recently-updated first; members of a pure cycle follow,
 *    in the same order.
 *  - `wall_order`: an explicit position within a wall. Initiatives that
 *    carry one come first in their wall, ascending; the rest keep the
 *    chain order.
 *
 * Walls: active/next/blocked with tasks, the same without tasks, backlog,
 * then closed (done/cancelled). Pure, so `npm test` covers it.
 */

export interface OrderableInitiative {
  id: string;
  status: string;
  updated: string | null;
  extra?: Record<string, unknown> | null;
}

function wall(it: OrderableInitiative, taskCount: number): number {
  if (it.status === 'done' || it.status === 'cancelled') return 3;
  if (it.status === 'backlog') return 2;
  return taskCount > 0 ? 0 : 1;
}

function wallOrder(it: OrderableInitiative): number | null {
  const v = it.extra?.wall_order;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

const byRecency = (a: OrderableInitiative, b: OrderableInitiative): number =>
  (b.updated ?? '').localeCompare(a.updated ?? '') || a.id.localeCompare(b.id);

/** The initiatives in roadmap order. `taskCounts` maps id → task count. */
export function orderInitiatives<T extends OrderableInitiative>(
  items: readonly T[],
  taskCounts: Readonly<Record<string, number>>,
): T[] {
  const byId = new Map(items.map((it) => [it.id, it] as const));
  const edges = new Map<string, string>();
  for (const it of items) {
    const nxt = it.extra?.next;
    if (typeof nxt === 'string' && nxt !== it.id && byId.has(nxt)) edges.set(it.id, nxt);
  }
  const pointedTo = new Set(edges.values());
  const heads = items.filter((it) => !pointedTo.has(it.id)).sort(byRecency);
  const visited = new Set<string>();
  const walked: T[] = [];
  for (const h of heads) {
    let cur: string | undefined = h.id;
    while (cur !== undefined && !visited.has(cur)) {
      visited.add(cur);
      walked.push(byId.get(cur)!);
      cur = edges.get(cur);
    }
  }
  const orphans = items.filter((it) => !visited.has(it.id)).sort(byRecency);
  const chain = [...walked, ...orphans];
  const pos = new Map(chain.map((it, i) => [it.id, i] as const));
  return chain.sort((a, b) => {
    const w = wall(a, taskCounts[a.id] ?? 0) - wall(b, taskCounts[b.id] ?? 0);
    if (w) return w;
    const oa = wallOrder(a);
    const ob = wallOrder(b);
    if (oa !== null && ob !== null && oa !== ob) return oa - ob;
    if (oa !== null && ob === null) return -1;
    if (oa === null && ob !== null) return 1;
    return pos.get(a.id)! - pos.get(b.id)!;
  });
}
