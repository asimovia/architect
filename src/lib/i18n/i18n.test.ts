// i18n.test.ts — every t('…') literal in the UI has its Spanish entry, with
// the same {placeholders}; and the language policy matches the sites'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pickLang, makeT } from './core.ts';

const SRC = join(import.meta.dirname, '..', '..');
const DICT = join(import.meta.dirname, 'es');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === '_parked' || n === 'node_modules' || n === 'i18n') return [];
    if (statSync(p).isDirectory()) return files(p);
    return /\.(tsx|ts)$/.test(n) && !n.endsWith('.test.ts') ? [p] : [];
  });
}

const ES: Record<string, string> = {};
for (const n of readdirSync(DICT).filter((n) => n.endsWith('.json'))) {
  Object.assign(ES, JSON.parse(readFileSync(join(DICT, n), 'utf8')));
}

const KEY = /\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort().join(',');

test('every t() string has a Spanish entry with the same placeholders', () => {
  const missing: string[] = [];
  const bad: string[] = [];
  for (const f of files(SRC)) {
    for (const m of readFileSync(f, 'utf8').matchAll(KEY)) {
      const q = m[1] ?? '';
      const raw = m[2] ?? '';
      if (q === '`' && raw.includes('${')) continue; // dynamic key: not checkable
      const en = raw.replace(/\\(['"`\\])/g, '$1');
      if (!(en in ES)) missing.push(`${f.slice(SRC.length + 1)}: ${en}`);
      else if (ph(en) !== ph(ES[en] ?? '')) bad.push(`${en} → ${ES[en]}`);
    }
  }
  assert.deepEqual(missing, [], 'add these to src/lib/i18n/es/<area>.json');
  assert.deepEqual(bad, [], 'placeholders differ');
});

test('language policy: cookie wins, then the first browser language', () => {
  assert.equal(pickLang('', ['es-MX', 'en']), 'es');
  assert.equal(pickLang('', ['en-US', 'es']), 'en');
  assert.equal(pickLang('mk_lang=en', ['es']), 'en');
  assert.equal(pickLang('a=1; mk_lang=es', ['en']), 'es');
  assert.equal(pickLang('', []), 'en');
  assert.equal(makeT('es', { 'Hi {n}': 'Hola {n}' })('Hi {n}', { n: 2 }), 'Hola 2');
  assert.equal(makeT('en', { Hi: 'Hola' })('Hi'), 'Hi');
});
