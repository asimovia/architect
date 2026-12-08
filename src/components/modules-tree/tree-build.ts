import { activeTaskIds, allModules, allTasks, type ModuleRow } from '~/state/project';
import type { ModuleTreeIndex } from '~/components/ModuleNode';

const OPEN_STATUSES = new Set(['active', 'next', 'blocked']);

type Counts = { total: number; active: number; inProgress: number };

export function buildModuleTree(): ModuleTreeIndex {
  const mods = allModules();
  const tasks = allTasks();
  const byParent = new Map<string, ModuleRow[]>();
  const byId = new Map<string, ModuleRow>();
  const own = new Map<string, Counts>();
  for (const m of mods) byId.set(m.id, m);
  for (const m of mods) {
    const p = m.parent && byId.has(m.parent) ? m.parent : '__root__';
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(m);
    own.set(m.id, { total: 0, active: 0, inProgress: 0 });
  }
  // `inProgress` is the narrow "being worked right now" signal behind the
  // row's live dot: a live conv on the task, not merely a queued status.
  const live = activeTaskIds();
  for (const t of tasks) {
    const mod = t.module ?? '';
    const c = own.get(mod);
    if (!c) continue;
    c.total += 1;
    if (OPEN_STATUSES.has(t.status)) c.active += 1;
    if (live.has(t.id)) c.inProgress += 1;
  }
  const agg = new Map<string, Counts>();
  const collect = (id: string): Counts => {
    const cached = agg.get(id);
    if (cached) return cached;
    const o = own.get(id) ?? { total: 0, active: 0, inProgress: 0 };
    let total = o.total;
    let active = o.active;
    let inProgress = o.inProgress;
    for (const k of byParent.get(id) ?? []) {
      const c = collect(k.id);
      total += c.total;
      active += c.active;
      inProgress += c.inProgress;
    }
    const r = { total, active, inProgress };
    agg.set(id, r);
    return r;
  };
  for (const m of mods) collect(m.id);
  for (const list of byParent.values()) {
    list.sort((a, b) => {
      if (a.id === 'project') return -1;
      if (b.id === 'project') return 1;
      const ca = agg.get(a.id)!;
      const cb = agg.get(b.id)!;
      return (cb.active - ca.active) || (cb.total - ca.total) || (a.title ?? a.id).localeCompare(b.title ?? b.id);
    });
  }
  return { byParent, byId, agg };
}

export function modulePasses(id: string, tree: ModuleTreeIndex, pill: 'all' | 'work' | 'stb'): boolean {
  if (pill === 'all') return true;
  const { byParent, agg } = tree;
  const stack = [id];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const a = agg.get(cur)?.active ?? 0;
    const isLeaf = !(byParent.get(cur)?.length);
    if (pill === 'work' && a > 0) return true;
    if (pill === 'stb' && a === 0 && isLeaf) return true;
    for (const k of byParent.get(cur) ?? []) stack.push(k.id);
  }
  return false;
}
