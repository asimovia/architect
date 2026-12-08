/**
 * diagram-render.ts — read a diagram's mermaid source from the project
 * store and render it. Returns an SVG string ready for `innerHTML`.
 */

import { daemonStore } from '~/state/daemon';
import { ensureMermaid } from '~/lib/cdn-loaders';
import type { DiagramRef } from '~/components/modules-tree/doc-index';

export async function renderDiagram(diagram: DiagramRef): Promise<string> {
  const client = daemonStore.state.client;
  if (!client) throw new Error('no daemon');
  const r = await client.projectShow(diagram.id);
  if (!r.ok) throw new Error(r.error);
  const src = r.data.body.replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '');
  const mermaid = await ensureMermaid();
  const id = 'mmd-' + Math.random().toString(36).slice(2);
  const { svg } = await mermaid.render(id, src);
  return svg;
}
