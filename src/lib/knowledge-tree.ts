/**
 * knowledge-tree.ts — the project's knowledge tree, built from doc rows.
 *
 * A doc with a `node` id is a concept in the tree; `parent` names its
 * parent node. A node whose parent is missing (or absent) is a root, so a
 * half-edited tree still renders whole. Pure, so `npm test` covers it.
 */

import type { DocLoad, DocRow } from './daemon/types/project.ts';

export interface KnowledgeNode {
  /** Knowledge-tree node id (what a member's `context` names). */
  id: string;
  /** Record id of the doc — what `show` takes. */
  docId: string;
  rev: number;
  title: string;
  desc: string;
  load: DocLoad;
  /** Body length in characters (0 = a pure grouping node). */
  chars: number;
  updated: string | null;
  children: KnowledgeNode[];
}

export function buildKnowledgeTree(docs: readonly DocRow[]): KnowledgeNode[] {
  const nodes = new Map<string, KnowledgeNode>();
  const parents = new Map<string, string>();
  for (const d of docs) {
    if (!d.node) continue;
    nodes.set(d.node, {
      id: d.node,
      docId: d.id,
      rev: d.rev,
      title: d.title || d.node,
      desc: d.descr ?? '',
      load: d.load ?? 'on-demand',
      chars: d.chars,
      updated: d.updated,
      children: [],
    });
    if (d.parent) parents.set(d.node, d.parent);
  }
  const roots: KnowledgeNode[] = [];
  for (const n of nodes.values()) {
    const p = parents.get(n.id);
    const parent = p && p !== n.id ? nodes.get(p) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }
  const byId = (a: KnowledgeNode, b: KnowledgeNode): number => a.id.localeCompare(b.id);
  const sortDeep = (list: KnowledgeNode[]): void => {
    list.sort(byId);
    for (const n of list) sortDeep(n.children);
  };
  sortDeep(roots);
  return roots;
}

/** How many nodes a branch brings along (itself included). */
export function countNodes(n: KnowledgeNode): number {
  return 1 + n.children.reduce((a, c) => a + countNodes(c), 0);
}
