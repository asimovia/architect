/**
 * DiagramsPanel — DIAGRAMS subtab (M4.4). Lists the mermaid sources kept
 * under the active scope's doc, renders the selected one inline. Mermaid
 * is CDN-loaded lazily (see cdn-loaders).
 */

import { createMemo, createResource, createSignal, For, Show, type JSX } from 'solid-js';
import { renderDiagram } from '~/lib/diagram-render';
import { diagramsForScope, type DiagramRef } from '~/components/modules-tree/doc-index';
import { t } from '~/lib/i18n';

/** A translated sentence with markup inside: `{slot}`s become the given nodes. */
function rich(s: string, slots: Record<string, JSX.Element>): JSX.Element[] {
  return s.split(/(\{\w+\})/).map((p) => {
    const m = /^\{(\w+)\}$/.exec(p);
    return m && m[1] && m[1] in slots ? slots[m[1]] : p;
  });
}

function kindIcon(kind: string): string {
  return kind === 'sequence' ? '⟿' : kind === 'schema' ? '⌑' : kind === 'flow' ? '⇢' : '◇';
}

export default function DiagramsPanel(props: { moduleId: string | null }) {
  const diagrams = createMemo(() => diagramsForScope(props.moduleId));
  const [activeSlug, setActiveSlug] = createSignal<string | null>(null);

  const current = createMemo<DiagramRef | null>(() => {
    const list = diagrams();
    if (!list.length) return null;
    const slug = activeSlug();
    return list.find((d) => d.slug === slug) ?? list[0] ?? null;
  });

  const [svg] = createResource(current, renderDiagram);

  return (
    <Show
      when={diagrams().length > 0}
      fallback={
        <div class="text-gray-500 text-sm px-4 py-6">
          {rich(t('No diagrams for this scope. Diagrams are mermaid sources stored as records under their doc: {path}.'), {
            path: <span class="font-mono">docs/&lt;category&gt;/&lt;slug&gt;/diagrams/&lt;name&gt;.mmd</span>,
          })}
        </div>
      }
    >
      <div class="flex flex-col h-full min-h-0">
        <div class="flex flex-wrap gap-1.5 px-1 py-2 border-b border-gray-800/60">
          <For each={diagrams()}>
            {(d) => (
              <button
                type="button"
                title={d.kind}
                onClick={() => setActiveSlug(d.slug)}
                class={`px-2.5 py-1 rounded text-[12px] font-mono ${
                  current()?.slug === d.slug
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-gray-900/40 text-gray-400 border border-gray-800 hover:border-gray-700'
                }`}
              >
                {kindIcon(d.kind)} {d.title || d.slug}
              </button>
            )}
          </For>
        </div>
        <div class="flex-1 overflow-y-auto px-6 py-6">
          <Show when={current()}>
            <header class="mb-4 pb-3 border-b border-gray-800/60 flex items-baseline gap-3 flex-wrap">
              <h2 class="text-base font-semibold tracking-tight">
                {current()!.title || current()!.slug}
              </h2>
              <span class="text-[10px] uppercase tracking-wider text-gray-500 font-mono">
                {current()!.kind}
              </span>
            </header>
            <Show
              when={svg() !== undefined}
              fallback={
                <p class="text-center text-gray-500 py-8 text-sm">
                  {svg.error ? t('Could not load diagram ({error}).', { error: String(svg.error) }) : t('Loading diagram…')}
                </p>
              }
            >
              <div class="diagram-svg" innerHTML={svg()} />
            </Show>
          </Show>
        </div>
      </div>
    </Show>
  );
}
