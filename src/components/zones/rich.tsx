import type { JSX } from 'solid-js';

/**
 * Render a translated sentence whose `{slot}` placeholders are elements
 * (inline code, emphasis), so the whole sentence is one dictionary entry
 * and each language keeps its own word order:
 *   rich(translated, { file: <code>cluster.yaml</code> }), where translated has a {file} slot
 */
export function rich(text: string, slots: Record<string, JSX.Element>): JSX.Element {
  return text.split(/(\{\w+\})/).map((part) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return key !== undefined && key in slots ? slots[key] : part;
  });
}
