/**
 * WorkflowsPanel — the project's reusable runbooks (Standard §14).
 *
 * Each runbook is a doc of kind `workflow` (`workflows/W<N>-…`); a record
 * of one run lives under `workflows/log/…` and is counted, not listed.
 * The list comes from the project snapshot; a card's body is read on
 * expand (`show`, cached by rev, so an edited runbook re-reads itself).
 */

import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { allDocs, type DocRow } from '~/state/project';
import { uiStore } from '~/state/ui';
import { Markdown } from '~/components/ui/Markdown';
import { useRecord } from '~/lib/use-record';
import { t } from '~/lib/i18n';

const RUN_LOG_PREFIX = 'workflows/log/';

/** `workflows/W9-daemon-release` → `W9`; anything else → the file stem. */
function workflowCode(id: string): string {
  const stem = id.slice(id.lastIndexOf('/') + 1);
  return /^(W\d+)-/.exec(stem)?.[1] ?? stem;
}

interface Workflow { doc: DocRow; code: string; runs: number }

export default function WorkflowsPanel() {
  const workflows = createMemo<Workflow[]>(() => {
    const docs = allDocs().filter((d) => d.kind === 'workflow');
    const runs = new Map<string, number>();
    for (const d of docs) {
      if (!d.id.startsWith(RUN_LOG_PREFIX)) continue;
      const code = workflowCode(d.id);
      runs.set(code, (runs.get(code) ?? 0) + 1);
    }
    return docs
      .filter((d) => !d.id.startsWith(RUN_LOG_PREFIX))
      .map((d) => ({ doc: d, code: workflowCode(d.id), runs: runs.get(workflowCode(d.id)) ?? 0 }))
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  });
  const [search, setSearch] = createSignal('');
  const [expanded, setExpanded] = createSignal<string | null>(null);

  // Ids repeat across projects (every project can have a W2): a switch
  // closes the open card. The search box is a UI preference and stays.
  createEffect(() => {
    void daemonStore.state.activeId;
    setExpanded(null);
  });

  const visible = createMemo<Workflow[]>(() => {
    const q = search().toLowerCase().trim();
    if (!q) return workflows();
    return workflows().filter((w) => `${w.doc.id} ${w.doc.title ?? ''}`.toLowerCase().includes(q));
  });

  const toggle = (id: string): void => {
    setExpanded(expanded() === id ? null : id);
  };

  return (
    <div class="flex-1 min-h-0 flex flex-col">
      <header class="px-6 pt-6 pb-3 border-b border-gray-800/60 flex items-center gap-3 flex-shrink-0">
        <div class="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
          <svg class="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h10" />
            <circle cx="18" cy="17" r="2.5" />
          </svg>
        </div>
        <div>
          <h1 class="text-base font-semibold text-gray-100">{t('Workflows')}</h1>
          <p class="text-xs text-gray-500">{t('Reusable runbooks — follow the matching one instead of improvising')}</p>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <Show when={workflows().length > 0}>
            <span class="text-[10px] font-mono uppercase tracking-wider text-gray-500">
              {t('{shown} of {total}', { shown: visible().length, total: workflows().length })}
            </span>
          </Show>
          <button
            type="button"
            onClick={() => uiStore.setActiveZone('architect')}
            class="px-2.5 py-1 rounded-md bg-gray-800/60 hover:bg-gray-700/60 text-gray-300 text-[11px] font-mono uppercase tracking-wider transition-colors"
          >
            {t('← back')}
          </button>
        </div>
      </header>

      <div class="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div class="max-w-3xl mx-auto">
          <div class="flex items-center gap-2 mb-4">
            <input
              type="text"
              placeholder={t('Search by id or title…')}
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
              class="bg-gray-900/60 border border-gray-800 rounded-md px-3 py-1.5 text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:border-violet-500/50 flex-1 max-w-xs"
            />
          </div>

          <Show when={workflows().length === 0}>
            <p class="text-sm text-gray-500">{t('No workflows in this project yet.')}</p>
          </Show>

          <ul class="space-y-3">
            <For each={visible()}>
              {(w) => (
                <WorkflowCard
                  workflow={w}
                  expanded={expanded() === w.doc.id}
                  onToggle={() => toggle(w.doc.id)}
                />
              )}
            </For>
          </ul>
        </div>
      </div>
    </div>
  );
}

function WorkflowCard(props: { workflow: Workflow; expanded: boolean; onToggle: () => void }) {
  const doc = () => props.workflow.doc;
  const file = useRecord(() => (props.expanded ? { id: doc().id, rev: doc().rev } : null));
  return (
    <li class="bg-gray-900/40 border border-gray-800/70 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => props.onToggle()}
        class="w-full px-4 py-3 flex items-start gap-3 text-left hover:bg-gray-900/60 transition-colors"
      >
        <span class="font-mono text-[10px] text-violet-300/90 bg-violet-500/10 border border-violet-500/25 rounded px-1.5 py-0.5 uppercase tracking-wider mt-0.5 flex-shrink-0">
          {props.workflow.code}
        </span>
        <div class="flex-1 min-w-0">
          <div class="text-sm text-gray-100 font-medium">{doc().title ?? doc().id}</div>
          <div class="text-[10px] text-gray-500 mt-0.5 flex flex-wrap items-center gap-2">
            <Show when={props.workflow.runs > 0}>
              <span class="font-mono">{props.workflow.runs === 1 ? t('1 run') : t('{n} runs', { n: props.workflow.runs })}</span>
            </Show>
            <Show when={doc().updated}>
              <Show when={props.workflow.runs > 0}><span class="text-gray-700">·</span></Show>
              <span class="font-mono">{t('updated {date}', { date: doc().updated ?? '' })}</span>
            </Show>
          </div>
        </div>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          class={`text-gray-600 flex-shrink-0 mt-1 transition-transform ${props.expanded ? 'rotate-180' : ''}`}>
          <path d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      <Show when={props.expanded}>
        <div class="px-4 pb-4 pt-2 border-t border-gray-800/60">
          <Show when={file.loading() && !file.record()}>
            <p class="text-xs text-gray-500 font-mono">{t('loading…')}</p>
          </Show>
          <Show when={!file.loading() && !file.record()}>
            <p class="text-xs text-red-400 font-mono">{t("couldn't load this workflow")}</p>
          </Show>
          <Show when={file.record()}>
            <Markdown
              text={file.body()}
              fallbackClass="whitespace-pre-wrap text-[12px] text-gray-300 font-mono leading-relaxed"
            />
          </Show>
        </div>
      </Show>
    </li>
  );
}
