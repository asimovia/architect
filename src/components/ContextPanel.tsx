/**
 * ContextPanel — the project's KNOWLEDGE TREE, one full-width column of
 * CONCEPTS (never filenames). Each node is a doc with a `node` id; it
 * shows a title, a 1-line description, a load policy, and its body on
 * demand (`show`, cached by rev).
 *
 *   • A circled-C ROOT sits at the top; bold emerald guides (├─ │ └─) drop
 *     from it so the tree reads as one connected whole.
 *   • Every node shows its concept title + 1-line description + a load
 *     badge (● pinned / ● skeleton / ● on-demand).
 *   • Opening a node reveals its body.
 *
 * The top badge shows the BASE LAYER — the map + pinned bodies every agent
 * starts from — as the daemon reports it (`GET /project`). Its size is
 * reported, never capped.
 *
 * Live: the rows come from the project snapshot, which the change feed
 * refreshes; an edited doc carries a new rev, so an open body re-reads.
 * `moduleId` is accepted for Cockpit wiring but ignored (knowledge is
 * project-wide).
 */

import { createMemo, createResource, For, Show, type JSX } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { allDocs, projectStore } from '~/state/project';
import { Markdown } from '~/components/ui/Markdown';
import { viewStore } from '~/state/view';
import { useRecord } from '~/lib/use-record';
import { buildKnowledgeTree, type KnowledgeNode } from '~/lib/knowledge-tree';
import type { BaseLayer, DocLoad } from '~/lib/daemon-client';
import { t, LOCALE } from '~/lib/i18n';

/** A translated sentence with markup inside: `{slot}`s become the given nodes. */
function rich(s: string, slots: Record<string, JSX.Element>): JSX.Element[] {
  return s.split(/(\{\w+\})/).map((p) => {
    const m = /^\{(\w+)\}$/.exec(p);
    return m && m[1] && m[1] in slots ? slots[m[1]] : p;
  });
}

interface Props {
  // Accepted for layout compatibility; deliberately unused — knowledge is a
  // project-wide surface and decouples from per-module selection.
  moduleId?: string | null;
}

const PROSE = [
  'prose prose-sm prose-invert max-w-none text-[13px] text-gray-300 leading-relaxed',
  '[&_h1]:hidden',
  '[&_h2]:text-[11px] [&_h2]:font-mono [&_h2]:uppercase [&_h2]:tracking-wider [&_h2]:text-gray-400 [&_h2]:mt-4 [&_h2]:mb-2',
  '[&_h3]:text-[13px] [&_h3]:font-semibold [&_h3]:text-gray-200 [&_h3]:mt-3 [&_h3]:mb-1',
  '[&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2 [&_li]:my-0.5',
  '[&_code]:font-mono [&_code]:text-[12px] [&_code]:text-emerald-300/90 [&_code]:bg-gray-900/60 [&_code]:px-1 [&_code]:rounded',
  '[&_pre]:bg-gray-950/70 [&_pre]:border [&_pre]:border-gray-800/60 [&_pre]:rounded [&_pre]:p-3 [&_pre]:my-3',
  '[&_a]:text-sky-300 [&_a]:underline',
  '[&_table]:border-collapse [&_table]:my-3 [&_table]:w-full',
  '[&_th]:text-left [&_th]:px-2 [&_th]:py-1 [&_th]:border [&_th]:border-gray-800/60 [&_th]:bg-gray-900/40 [&_th]:text-[11px]',
  '[&_td]:px-2 [&_td]:py-1 [&_td]:border [&_td]:border-gray-800/60 [&_td]:text-[12px]',
].join(' ');

export default function ContextPanel(_props: Props) {
  const tree = createMemo(() => buildKnowledgeTree(allDocs()));
  // Re-read the base layer whenever the snapshot refreshes.
  const [base] = createResource(
    () => (projectStore.state.lastRefresh ? `${daemonStore.state.activeId ?? ''}|${projectStore.state.lastRefresh}` : null),
    async (): Promise<BaseLayer | null> => {
      const client = daemonStore.state.client;
      if (!client) return null;
      const r = await client.projectBase();
      return r.ok ? r.data : null;
    },
  );

  return (
    <div class="flex flex-col h-full min-h-0">
      <Show when={projectStore.state.snapshot}
        fallback={
          <div class="text-gray-500 text-sm px-4 py-6">
            <Show when={!daemonStore.state.client} fallback={<>{t('Loading knowledge tree…')}</>}>
              {t('No daemon connected.')}
            </Show>
          </div>
        }
      >
        <BaseBadge base={base() ?? null} />
        <Legend />
        <div class="flex-1 overflow-y-auto px-4 py-3">
          <Show when={tree().length > 0} fallback={<EmptyTree />}>
            <div class="relative">
              <div class="relative flex items-center" style={{ height: '30px' }}>
                <div
                  class={`absolute rounded-full ${LINE}`}
                  style={{ left: `${HALF - 1}px`, top: '15px', bottom: '0', width: VW }}
                />
                <span
                  class="relative z-10 inline-flex items-center justify-center rounded-full border-2 border-emerald-500/80 bg-black text-emerald-400 text-[10px] font-bold leading-none"
                  style={{ width: '18px', height: '18px', 'margin-left': `${HALF - 9}px` }}
                  title={t('knowledge root')}
                >
                  C
                </span>
                <span class="ml-2 text-[11px] font-mono uppercase tracking-wider text-gray-500">{t('knowledge')}</span>
              </div>
              <ul class="text-[13px]">
                <For each={tree()}>
                  {(node, i) => (
                    <TreeNode
                      node={node}
                      depth={1}
                      isLast={i() === tree().length - 1}
                      ancestorLines={[]}
                    />
                  )}
                </For>
              </ul>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}

function BaseBadge(props: { base: BaseLayer | null }) {
  return (
    <div class="flex items-center gap-3 px-4 py-2 border-b border-gray-800/60 text-[11px]">
      <span
        class="font-mono px-2 py-0.5 rounded border text-emerald-300 border-emerald-500/30 bg-emerald-500/5"
        title={t('What every agent starts from: the map + the pinned bodies')}
      >
        <Show when={props.base} fallback={<>{t('base …')}</>}>
          {(b) => <>{t('base {chars} chars · ~{tokens} tok', { chars: b().chars.toLocaleString(LOCALE), tokens: b().approx_tokens.toLocaleString(LOCALE) })}</>}
        </Show>
      </span>
      <Show when={props.base && props.base.pinned.length > 0}>
        <span class="text-gray-500 font-mono truncate" title={props.base!.pinned.join('\n')}>
          {t('{n} pinned', { n: props.base!.pinned.length })}
        </span>
      </Show>
      <div class="flex-1" />
      <span class="flex items-center gap-1.5 text-gray-500" title={t('Synced live with the daemon')}>
        <span class="relative flex h-1.5 w-1.5">
          <span class="absolute inline-flex h-full w-full rounded-full bg-emerald-400/60 animate-ping" />
          <span class="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </span>
        {t('live')}
      </span>
    </div>
  );
}

function Legend() {
  return (
    <div class="flex items-center gap-4 px-4 py-1.5 border-b border-gray-800/40 text-[10px] text-gray-500">
      <span class="flex items-center gap-1.5"><Dot load="pinned" />{t('pinned — body on every spawn')}</span>
      <span class="flex items-center gap-1.5"><Dot load="skeleton" />{t('skeleton — title + description only')}</span>
      <span class="flex items-center gap-1.5"><Dot load="on-demand" />{t('on-demand — fetched when needed')}</span>
    </div>
  );
}

const DOT_CLS: Record<DocLoad, string> = {
  pinned: 'bg-emerald-400',
  skeleton: 'bg-sky-400',
  'on-demand': 'bg-gray-500',
};
function Dot(props: { load: DocLoad }) {
  return <span class={`inline-block w-2 h-2 rounded-sm flex-shrink-0 ${DOT_CLS[props.load]}`} aria-hidden="true" />;
}

function EmptyTree() {
  return (
    <div class="text-[12px] text-gray-500 italic px-4 py-3 leading-relaxed">
      <p class="mb-2">{t('No knowledge tree yet.')}</p>
      <p>{rich(t('A doc joins the tree when it carries a {node} id (and a {parent} to nest it): {cmd}.'), {
        node: <code class="font-mono text-gray-400">node</code>,
        parent: <code class="font-mono text-gray-400">parent</code>,
        cmd: <code class="font-mono text-gray-400">meshkore.py set &lt;doc&gt; node=&lt;id&gt; parent=&lt;id&gt; load=skeleton</code>,
      })}</p>
    </div>
  );
}

// ── Tree-guide geometry (unchanged — drawn with absolute 1px divs so it
// stays correct at any depth, independent of background colour) ──
const INDENT = 18;
const HALF = 12;
const ROWCENTER = 13;
const LINE = 'bg-emerald-500/70';
const VW = '2px';
const HH = '2px';

function TreeNode(props: {
  node: KnowledgeNode;
  depth: number;
  isLast: boolean;
  ancestorLines: boolean[];
}) {
  const hasChildren = () => props.node.children.length > 0;
  const hasBody = () => props.node.chars > 0;
  // The tree STRUCTURE (titles + descriptions + children) is ALWAYS shown.
  // The toggle only opens/closes a node's on-demand BODY (the file content).
  const isBodyOpen = () => viewStore.isContextNodeExpanded(props.node.id);

  const toggle = () => {
    if (!hasBody()) return;
    viewStore.toggleContextNode(props.node.id);
  };

  const childLines = (): boolean[] => [...props.ancestorLines, !props.isLast];

  // Body read when opened; a new rev (the doc was edited) re-reads it.
  const file = useRecord(() => (hasBody() && isBodyOpen() ? { id: props.node.docId, rev: props.node.rev } : null));

  const rowPad = () => `${4 + props.depth * INDENT}px`;
  const ownX = (props.depth - 1) * INDENT + HALF;
  // Align the description (and body) under the TITLE's first letter:
  // rowPad (4 + depth*INDENT) + toggle 16 + gap 6 + dot 8 + gap 6 ≈ +40.
  const descIndent = () => `${props.depth * INDENT + 40}px`;

  return (
    <li class="relative">
      <Show when={props.depth >= 1}>
        <div class="absolute inset-0 z-10 pointer-events-none">
          <For each={props.ancestorLines}>
            {(on, i) => (
              <Show when={on}>
                <div
                  class={`absolute rounded-full ${LINE}`}
                  style={{ left: `${i() * INDENT + HALF - 1}px`, top: '0', bottom: '0', width: VW }}
                />
              </Show>
            )}
          </For>
          <div
            class={`absolute rounded-full ${LINE}`}
            style={
              props.isLast
                ? { left: `${ownX - 1}px`, top: '0', height: `${ROWCENTER}px`, width: VW }
                : { left: `${ownX - 1}px`, top: '0', bottom: '0', width: VW }
            }
          />
          <div
            class={`absolute rounded-full ${LINE}`}
            style={{ left: `${ownX - 1}px`, top: `${ROWCENTER - 1}px`, width: `${INDENT + 2}px`, height: HH }}
          />
        </div>
      </Show>

      <div
        onClick={toggle}
        class={`group relative flex items-center gap-1.5 px-2 min-h-[26px] rounded transition-colors ${
          hasBody() ? 'cursor-pointer' : 'cursor-default'
        } ${isBodyOpen() ? 'text-emerald-100' : 'hover:bg-gray-800/40 text-gray-300'}`}
        style={{ 'padding-left': rowPad() }}
      >
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); toggle(); }}
          disabled={!hasBody()}
          class={`w-4 h-4 flex-shrink-0 inline-flex items-center justify-center rounded font-mono text-[11px] leading-none transition-colors ${
            !hasBody()
              ? 'text-transparent cursor-default'
              : isBodyOpen()
                ? 'text-emerald-300 bg-emerald-500/10'
                : 'text-gray-500 bg-gray-900/60 hover:text-emerald-300 hover:bg-emerald-500/10'
          }`}
          title={hasBody() ? (isBodyOpen() ? t('close content') : t('open content')) : ''}
          aria-label={hasBody() ? (isBodyOpen() ? t('collapse body') : t('open body')) : ''}
        >
          {hasBody() ? (isBodyOpen() ? '−' : '+') : ''}
        </button>

        {/* load policy dot */}
        <Dot load={props.node.load} />

        {/* concept title */}
        <span class={`flex-shrink-0 ${hasChildren() ? 'font-semibold text-gray-100' : 'text-gray-200'}`}>
          {props.node.title}
        </span>

        {/* token weight (pinned only — that's the spawn cost) */}
        <span class="ml-auto flex items-center gap-1.5 flex-shrink-0 pl-2">
          <Show when={props.node.load === 'pinned' && props.node.chars > 0}>
            <span class="text-[10px] font-mono text-emerald-400/70" title={t("body in every agent's base layer")}>
              ~{Math.round(props.node.chars / 4)}t
            </span>
          </Show>
        </span>
      </div>

      {/* Description — ALWAYS below the title (no box), smaller, left-aligned
          under the title's first letter, 1-3 lines, within the branch lines. */}
      <Show when={props.node.desc}>
        <p
          class="text-[12px] text-gray-500 leading-relaxed pr-3 pb-1"
          style={{ 'margin-left': descIndent() }}
        >
          {props.node.desc}
        </p>
      </Show>

      {/* On-demand body (the file content) — opens on click, for nodes that
          carry one. */}
      <Show when={hasBody() && isBodyOpen()}>
        <div
          class="my-1.5 mr-2 rounded-lg border border-gray-800/70 bg-gray-950/40 overflow-hidden"
          style={{ 'margin-left': descIndent() }}
        >
          <div class="flex items-center gap-3 px-4 py-2 border-b border-gray-800/60 bg-gray-900/30 text-[10px] text-gray-500">
            <span class="font-mono uppercase tracking-wider text-gray-400">{props.node.title}</span>
            <Show when={props.node.updated}><span>{t('updated: {date}', { date: props.node.updated ?? '' })}</span></Show>
            <span class="ml-auto font-mono text-gray-600">{props.node.load}</span>
          </div>
          <div class="px-4 py-3">
            <Show
              when={!file.loading() || file.record()}
              fallback={<p class="text-[11px] text-gray-500 italic">{t('loading…')}</p>}
            >
              <Show
                when={file.record()}
                fallback={<p class="text-[11px] text-amber-300/70 italic">{t("couldn't load content")}</p>}
              >
                <Markdown text={file.body().trim()} class={PROSE} />
              </Show>
            </Show>
          </div>
        </div>
      </Show>

      {/* Child concepts — ALWAYS visible (the structure is open). */}
      <Show when={hasChildren()}>
        <ul>
          <For each={props.node.children}>
            {(child, i) => (
              <TreeNode
                node={child}
                depth={props.depth + 1}
                isLast={i() === props.node.children.length - 1}
                ancestorLines={childLines()}
              />
            )}
          </For>
        </ul>
      </Show>
    </li>
  );
}
