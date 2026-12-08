import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKnowledgeTree, countNodes } from './knowledge-tree.ts';
import type { DocRow } from './daemon/types/project.ts';

const doc = (p: Partial<DocRow> & { id: string }): DocRow => ({
  rev: 1, updated: null, extra: {}, chars: 0, kind: 'context', node: null, parent: null,
  title: null, descr: null, load: null, ...p,
});

test('nodes nest under their parent; plain docs stay out of the tree', () => {
  const tree = buildKnowledgeTree([
    doc({ id: 'context/overview', node: 'project.idea', parent: 'project', title: 'Idea', chars: 10, load: 'pinned' }),
    doc({ id: 'project', node: 'project', title: 'Project', kind: 'node' }),
    doc({ id: 'docs/ops/x' }),
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0]!.id, 'project');
  assert.equal(tree[0]!.children[0]!.docId, 'context/overview');
  assert.equal(tree[0]!.children[0]!.load, 'pinned');
  assert.equal(countNodes(tree[0]!), 2);
});

test('a node whose parent is missing is a root, not dropped', () => {
  const tree = buildKnowledgeTree([doc({ id: 'a', node: 'a.b', parent: 'a' })]);
  assert.deepEqual(tree.map((n) => n.id), ['a.b']);
});
