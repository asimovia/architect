/**
 * yaml-lite.ts — the YAML subset project records use (mappings, lists,
 * scalars, inline `[a, b]`, quoted strings, `#` comments, block scalars).
 * The same subset the project tool reads; enough for links.yaml-style
 * registries kept as records. Pure, so `npm test` covers it.
 */

export type YamlValue = string | boolean | null | YamlValue[] | { [k: string]: YamlValue };

function splitInline(body: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = '';
  for (const ch of body) {
    if (q) {
      cur += ch;
      if (ch === q) q = '';
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function scalar(raw: string): YamlValue {
  let v = raw.trim();
  if (!v) return '';
  const q = v[0];
  if ((q === '"' || q === "'") && v.length >= 2) {
    // A quoted value may still carry a trailing comment: "x"   # note
    const end = v.indexOf(q, 1);
    if (end > 0) {
      const inner = v.slice(1, end);
      return q === '"' ? inner.replace(/\\"/g, '"') : inner.replace(/''/g, "'");
    }
  }
  if (v.startsWith('[') && v.endsWith(']')) {
    const body = v.slice(1, -1).trim();
    return body ? splitInline(body).map(scalar) : [];
  }
  const c = /^(.*?)\s+#.*$/.exec(v);
  if (c && !v.startsWith('{')) v = c[1]!.trim();
  if (v === 'true' || v === 'false') return v === 'true';
  if (v === 'null' || v === '~') return null;
  return v;
}

export function parseYaml(text: string): YamlValue {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim() && !l.trimStart().startsWith('#'));
  const ind = (s: string): number => s.length - s.trimStart().length;

  const parse = (start: number, level: number): [YamlValue, number] => {
    let i = start;
    if (i >= lines.length) return [null, i];
    if (lines[i]!.trimStart().startsWith('-')) {
      const seq: YamlValue[] = [];
      while (i < lines.length && ind(lines[i]!) === level && lines[i]!.trimStart().startsWith('-')) {
        const item = lines[i]!.trimStart().slice(1).trim();
        if (/^[\w.\-"']+\s*:(\s|$)/.test(item)) {
          lines[i] = ' '.repeat(level + 2) + item;
          const [val, next] = parse(i, level + 2);
          seq.push(val);
          i = next;
        } else {
          seq.push(scalar(item));
          i += 1;
        }
      }
      return [seq, i];
    }
    const map: { [k: string]: YamlValue } = {};
    while (i < lines.length && ind(lines[i]!) === level) {
      const m = /^\s*([^:]+?)\s*:(?:\s+(.*))?$/.exec(lines[i]!);
      if (!m) { i += 1; continue; }
      const key = m[1]!.trim().replace(/^["']|["']$/g, '');
      const rest = (m[2] ?? '').trim();
      i += 1;
      if (/^[|>][-+]?$/.test(rest)) {
        const buf: string[] = [];
        while (i < lines.length && ind(lines[i]!) > level) { buf.push(lines[i]!.trim()); i += 1; }
        map[key] = buf.join(rest.startsWith('|') ? '\n' : ' ');
      } else if (rest) {
        map[key] = scalar(rest);
      } else if (i < lines.length && ind(lines[i]!) > level) {
        const [val, next] = parse(i, ind(lines[i]!));
        map[key] = val;
        i = next;
      } else if (i < lines.length && ind(lines[i]!) === level && lines[i]!.trimStart().startsWith('- ')) {
        const [val, next] = parse(i, level);
        map[key] = val;
        i = next;
      } else {
        map[key] = '';
      }
    }
    return [map, i];
  };

  if (lines.length === 0) return {};
  return parse(0, ind(lines[0]!))[0];
}
