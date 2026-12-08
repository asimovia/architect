/**
 * doc-index.ts — which docs and diagrams belong to which scope.
 *
 * Diagrams are mermaid sources kept as project records under the doc they
 * illustrate: `docs/<category>/<slug>/diagrams/<name>.mmd`. A module's
 * context doc is `docs/modules/<moduleId>`.
 *
 * The scope ID format the rest of the cockpit uses:
 *   - `null`                      → the whole project
 *   - `<moduleId>`                → a module row
 *   - `doc:<category>/<slug>`     → a project doc that carries diagrams
 */

import { createMemo } from 'solid-js';
import { allDocs, allRecords } from '~/state/project';

export const PROJECT_DOC_SCOPE_PREFIX = 'doc:';

export interface DiagramRef {
  /** Record id of the mermaid source. */
  id: string;
  rev: number;
  /** File stem, unique within its doc. */
  slug: string;
  kind: 'sequence' | 'schema' | 'flow' | 'diagram';
  title: string;
}

const DIAGRAM_RE = /^docs\/([^/]+)\/(.+)\/diagrams\/([^/]+)\.mmd$/;

function diagramKind(slug: string): DiagramRef['kind'] {
  if (/sequence/.test(slug)) return 'sequence';
  if (/schema|erd|tree/.test(slug)) return 'schema';
  if (/flow/.test(slug)) return 'flow';
  return 'diagram';
}

/** `docs/<category>/<slug>` → its diagrams, in name order. */
export const diagramsByDoc = createMemo<Map<string, DiagramRef[]>>(() => {
  const map = new Map<string, DiagramRef[]>();
  for (const r of allRecords()) {
    const m = DIAGRAM_RE.exec(r.id);
    if (!m) continue;
    const doc = `docs/${m[1]}/${m[2]}`;
    const slug = m[3]!;
    const list = map.get(doc) ?? [];
    list.push({ id: r.id, rev: r.rev, slug, kind: diagramKind(slug), title: slug.replace(/[-_]+/g, ' ') });
    map.set(doc, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.slug.localeCompare(b.slug));
  return map;
});

/** Module-scoped indicators. */
export interface ModuleDocFlags { hasContext: boolean; hasDiagrams: boolean; }
export const moduleDocFlags = createMemo<Map<string, ModuleDocFlags>>(() => {
  const map = new Map<string, ModuleDocFlags>();
  const diagrams = diagramsByDoc();
  for (const d of allDocs()) {
    const m = /^docs\/modules\/([^/]+)$/.exec(d.id);
    if (!m) continue;
    map.set(m[1]!, { hasContext: true, hasDiagrams: (diagrams.get(d.id)?.length ?? 0) > 0 });
  }
  return map;
});

/** Project docs (outside `docs/modules/`) that carry diagrams —
 *  selecting one scopes the Diagrams panel to it. */
export interface ProjectDoc {
  scopeId: string;     // `doc:<category>/<slug>`
  label: string;
  category: string;
  slug: string;
}
const CATEGORY_ORDER: Record<string, number> = {
  architecture: 0,
  product: 1,
  conventions: 2,
  security: 3,
  deploy: 4,
  ops: 5,
};
export const projectDocs = createMemo<ProjectDoc[]>(() => {
  const titles = new Map(allDocs().map((d) => [d.id, d.title] as const));
  const out: ProjectDoc[] = [];
  for (const doc of diagramsByDoc().keys()) {
    const rest = doc.slice('docs/'.length);
    const idx = rest.indexOf('/');
    const category = rest.slice(0, idx);
    if (category === 'modules') continue;
    const slug = rest.slice(idx + 1);
    out.push({
      scopeId: `${PROJECT_DOC_SCOPE_PREFIX}${category}/${slug}`,
      label: titles.get(doc) ?? slug,
      category,
      slug,
    });
  }
  out.sort((a, b) => {
    const oa = CATEGORY_ORDER[a.category] ?? 99;
    const ob = CATEGORY_ORDER[b.category] ?? 99;
    if (oa !== ob) return oa - ob;
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    return a.label.localeCompare(b.label);
  });
  return out;
});

/** The diagrams for a scope. The whole-project scope shows the
 *  architecture diagrams (cluster layout first). */
export function diagramsForScope(scope: string | null): DiagramRef[] {
  const byDoc = diagramsByDoc();
  if (!scope) {
    const arch = [...byDoc.entries()]
      .filter(([doc]) => doc.startsWith('docs/architecture/'))
      .sort(([a], [b]) => Number(b.endsWith('/cluster-layout')) - Number(a.endsWith('/cluster-layout')));
    return arch[0]?.[1] ?? [...byDoc.values()][0] ?? [];
  }
  if (scope.startsWith(PROJECT_DOC_SCOPE_PREFIX)) {
    return byDoc.get(`docs/${scope.slice(PROJECT_DOC_SCOPE_PREFIX.length)}`) ?? [];
  }
  return byDoc.get(`docs/modules/${scope}`) ?? [];
}
