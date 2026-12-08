import { test } from 'node:test';
import assert from 'node:assert/strict';

import { orderInitiatives } from './initiative-order.ts';

const it = (id: string, status: string, updated: string, extra: Record<string, unknown> = {}) =>
  ({ id, status, updated, extra });

test('the `next` chain sets the order within a wall', () => {
  const items = [
    it('c', 'active', '2026-01-03'),
    it('a', 'active', '2026-01-01', { next: 'b' }),
    it('b', 'active', '2026-01-02', { next: 'c' }),
  ];
  const ids = orderInitiatives(items, { a: 1, b: 1, c: 1 }).map((x) => x.id);
  assert.deepEqual(ids, ['a', 'b', 'c']);
});

test('without curation, the most recently updated leads (negative control)', () => {
  const items = [it('a', 'active', '2026-01-01'), it('b', 'active', '2026-01-02')];
  assert.deepEqual(orderInitiatives(items, { a: 1, b: 1 }).map((x) => x.id), ['b', 'a']);
});

test('walls: with tasks, without tasks, backlog, closed', () => {
  const items = [
    it('done1', 'done', '2026-01-09'),
    it('back', 'backlog', '2026-01-08'),
    it('empty', 'next', '2026-01-07'),
    it('busy', 'active', '2026-01-01'),
    it('gone', 'cancelled', '2026-01-10'),
  ];
  const ids = orderInitiatives(items, { busy: 2 }).map((x) => x.id);
  assert.deepEqual(ids, ['busy', 'empty', 'back', 'gone', 'done1']);
});

test('wall_order wins inside a wall; unordered ones follow the chain', () => {
  const items = [
    it('x', 'active', '2026-01-03'),
    it('y', 'active', '2026-01-02', { wall_order: 1 }),
    it('z', 'active', '2026-01-01', { wall_order: 0 }),
  ];
  assert.deepEqual(orderInitiatives(items, { x: 1, y: 1, z: 1 }).map((i) => i.id), ['z', 'y', 'x']);
});

test('a cycle neither loops nor drops anyone', () => {
  const items = [it('a', 'active', '2026-01-01', { next: 'b' }), it('b', 'active', '2026-01-02', { next: 'a' })];
  const ids = orderInitiatives(items, {}).map((x) => x.id);
  assert.deepEqual([...ids].sort(), ['a', 'b']);
});
