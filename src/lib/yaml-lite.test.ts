import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYaml } from './yaml-lite.ts';

test('a links registry: nested maps, list of maps, comments, quoted values', () => {
  const doc = [
    '# registry',
    'version: 1',
    'modules:',
    '  - id: api',
    '    prod:',
    '      url: "https://api.example.com"   # canonical',
    '      deployed_version: ""',
    '    repo:',
    '      branch: main',
    'bookmarks:',
    '  - id: std',
    '    url: https://example.com/standard',
    '    tags: [spec, docs]',
  ].join('\n');
  assert.deepEqual(parseYaml(doc), {
    version: '1',
    modules: [{ id: 'api', prod: { url: 'https://api.example.com', deployed_version: '' }, repo: { branch: 'main' } }],
    bookmarks: [{ id: 'std', url: 'https://example.com/standard', tags: ['spec', 'docs'] }],
  });
});

test('booleans, null and an empty document', () => {
  assert.deepEqual(parseYaml('a: true\nb: ~\n'), { a: true, b: null });
  assert.deepEqual(parseYaml(''), {});
});
