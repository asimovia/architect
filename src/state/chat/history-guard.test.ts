import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bumpClusterEpoch, captureClusterEpoch, isCurrentEpoch } from '../../lib/swap-guard.ts';

// The store-bound `historyLoadIsCurrent` composes exactly these two rules;
// they are pinned here where node --test can reach them (no Solid store).
function current(token: ReturnType<typeof captureClusterEpoch>, clientProject: string | undefined, active: string | null): boolean {
  if (!isCurrentEpoch(token)) return false;
  return !clientProject || !active || clientProject === active;
}

test('acme 2026-09-27 — MeshKore history requested, operator lands on acme: dropped', () => {
  bumpClusterEpoch('meshkore-main');
  const t = captureClusterEpoch();
  bumpClusterEpoch('acme'); // the add flow switches while the fetch is in flight
  assert.equal(current(t, 'meshkore-main', 'acme'), false);
});

test('a client of another project is refused even without a switch', () => {
  bumpClusterEpoch('acme');
  const t = captureClusterEpoch();
  assert.equal(current(t, 'meshkore-main', 'acme'), false);
  assert.equal(current(t, 'acme', 'acme'), true);
  assert.equal(current(t, undefined, 'acme'), true); // legacy client, no project header
});
