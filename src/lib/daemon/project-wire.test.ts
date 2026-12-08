/**
 * project-wire.test.ts — the argv the cockpit hands the project tool, and
 * how a refusal is read. The load-bearing rule: a 409 conflict (re-read
 * and retry) must never be confused with a 409 setup failure (show the
 * fix, retrying cannot help) — each case below has its counterpart.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decodeFailure, fieldArg, newArgv, setArgv, viewQuery } from './project-wire.ts';

test('fields travel as one field=value word each; lists as JSON; null clears', () => {
  assert.equal(fieldArg('title', 'a = b'), 'title=a = b');
  assert.equal(fieldArg('context', ['x', 'y']), 'context=["x","y"]');
  assert.equal(fieldArg('model', null), 'model=');
  assert.throws(() => fieldArg('-x', 'v'));
  assert.throws(() => fieldArg('a=b', 'v'));
});

test('a write carries the rev it was read at', () => {
  assert.deepEqual(setArgv('T1', { status: 'active' }, 4), ['set', 'T1', 'status=active', '--if-rev=4']);
  assert.deepEqual(newArgv('members', { id: 'dev' }), ['new', 'members', 'id=dev']);
  assert.throws(() => setArgv('T1', {}, 4), 'an empty set is refused before it reaches the daemon');
});

test('view queries drop empty values and spell true as 1', () => {
  assert.equal(viewQuery({ q: 'a b', open: true, all: false, kind: '' }), '?q=a%20b&open=1');
  assert.equal(viewQuery({}), '');
});

test('409 without a fix is a revision conflict', () => {
  const d = decodeFailure(409, JSON.stringify({ error: 'T1 changed since rev 4 (now 5)' }));
  assert.equal(d.failure, 'conflict');
  assert.equal(d.fix, undefined);
});

test('409 with a fix is a setup failure, not a conflict', () => {
  const d = decodeFailure(409, JSON.stringify({ error: 'not_migrated', fix: 'meshkore.py migrate' }));
  assert.equal(d.failure, 'setup');
  assert.equal(d.fix, 'meshkore.py migrate');
  assert.notEqual(d.error, 'not_migrated', 'the code is translated for the operator');
});

test('other statuses map to their failure kinds', () => {
  assert.equal(decodeFailure(422, '{"error":"status must be one of …"}').failure, 'rule');
  assert.equal(decodeFailure(400, '{"error":"bad"}').failure, 'bad_args');
  assert.equal(decodeFailure(404, '{"error":"unknown ref"}').failure, 'not_found');
  assert.equal(decodeFailure(403, '').failure, 'forbidden');
  assert.equal(decodeFailure(0, '', 'timeout').failure, 'network');
  assert.equal(decodeFailure(500, 'boom').error, 'Boom');
});
