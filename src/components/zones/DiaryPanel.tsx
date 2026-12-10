/**
 * DiaryPanel — the project diary, newest day first.
 *
 * `diary` lists the days on record (with sizes); `diary <day>` reads one
 * day's text. The list is re-read whenever the project snapshot refreshes
 * (the change feed fires on every write, diary entries included). The
 * newest days open expanded so the diary reads as a feed; older ones are
 * titles until opened. A day's text is read once per `updated` stamp.
 *
 * Per-project: the list, the open set and the text cache are keyed on the
 * active project and reset on switch, so days never cross projects.
 */

import { For, Show, createEffect, createResource, createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { projectStore } from '~/state/project';
import { uiStore } from '~/state/ui';
import { Markdown } from '~/components/ui/Markdown';
import type { DiaryDay } from '~/lib/daemon-client';
import { t } from '~/lib/i18n';
import { rich } from './rich';

const DEFAULT_EXPANDED = 3;

function kb(chars: number): string {
  return chars >= 1024 ? `${(chars / 1024).toFixed(1)} KB` : `${chars} B`;
}

export default function DiaryPanel() {
  const [open, setOpen] = createSignal<Set<string>>(new Set());
  let seededFor: string | null = null;

  const [listing] = createResource(
    () => {
      const project = daemonStore.state.activeId;
      return project ? { project, tick: projectStore.state.lastRefresh } : null;
    },
    async (input): Promise<{ project: string; days: DiaryDay[] }> => {
      const client = daemonStore.state.client;
      if (!client || daemonStore.state.activeId !== input.project) return { project: input.project, days: [] };
      const r = await client.projectDiary();
      if (!r.ok) throw new Error(r.error);
      return { project: input.project, days: [...r.data.results].sort((a, b) => b.day.localeCompare(a.day)) };
    },
  );
  // Only the active project's listing is ever shown.
  const days = Object.assign(
    (): DiaryDay[] | undefined => {
      const l = listing.error ? undefined : listing();
      return l && l.project === daemonStore.state.activeId ? l.days : undefined;
    },
    {
      get error() { return listing.error as unknown; },
      get loading() { return listing.loading; },
    },
  );

  // A switch resets the open set; the first list of a project opens the
  // newest days.
  createEffect(() => {
    const project = daemonStore.state.activeId;
    const list = days();
    if (project !== seededFor) {
      setOpen(new Set<string>());
      if (!list) return;
      seededFor = project;
      setOpen(new Set(list.slice(0, DEFAULT_EXPANDED).map((d) => d.day)));
    }
  });

  const toggle = (day: string): void => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  };

  return (
    <div class="flex-1 min-h-0 flex flex-col">
      <header class="px-6 pt-6 pb-3 border-b border-gray-800/60 flex items-center gap-3 flex-shrink-0">
        <div class="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
          <svg class="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M4 4h12a2 2 0 012 2v14l-4-2-4 2-4-2-2 2V6a2 2 0 012-2z" />
            <path d="M8 8h8M8 12h8M8 16h5" />
          </svg>
        </div>
        <div>
          <h1 class="text-base font-semibold text-gray-100">{t('Diary')}</h1>
          <p class="text-xs text-gray-500">{t('What got done, day by day')}</p>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <Show when={(days() ?? []).length > 0}>
            <span class="text-[10px] font-mono uppercase tracking-wider text-gray-500">
              {(days() ?? []).length === 1 ? t('1 day') : t('{n} days', { n: (days() ?? []).length })}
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
        <div class="max-w-3xl mx-auto space-y-3">
          <Show when={days.error}>
            <div class="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              <p class="font-semibold mb-1">{t("Couldn't read the diary.")}</p>
              <p class="text-red-300/80 font-mono text-[12px]">{String(days.error instanceof Error ? days.error.message : days.error)}</p>
            </div>
          </Show>
          <Show when={days.loading && !days()}>
            <p class="text-sm text-gray-500">{t('Loading the diary…')}</p>
          </Show>
          <Show when={!days.loading && !days.error && (days() ?? []).length === 0}>
            <p class="text-sm text-gray-500">
              {rich(t('No diary entries yet. Agents add them with {command}.'), {
                command: <code class="font-mono text-amber-300/80">meshkore.py log "…"</code>,
              })}
            </p>
          </Show>

          <For each={days.error ? [] : (days() ?? [])}>
            {(d) => <DayCard day={d} open={open().has(d.day)} onToggle={() => toggle(d.day)} />}
          </For>
        </div>
      </div>
    </div>
  );
}

function DayCard(props: { day: DiaryDay; open: boolean; onToggle: () => void }) {
  // Source carries `updated` so an edited day re-reads; parked while closed.
  const [text] = createResource(
    () => (props.open ? { project: daemonStore.state.activeId, day: props.day.day, updated: props.day.updated } : null),
    async (input): Promise<string> => {
      const client = daemonStore.state.client;
      if (!client || daemonStore.state.activeId !== input.project) return '';
      const r = await client.projectDiaryDay(input.day);
      if (!r.ok) throw new Error(r.error);
      return r.data.text ?? '';
    },
  );

  return (
    <section class="bg-gray-900/40 border border-gray-800/70 rounded-lg">
      <button
        type="button"
        onClick={() => props.onToggle()}
        aria-expanded={props.open}
        class="w-full flex items-center gap-2 px-4 py-2.5 text-left"
      >
        <span class="inline-block w-3 text-gray-600" aria-hidden="true">{props.open ? '▾' : '▸'}</span>
        <span class="text-sm font-semibold text-gray-100 font-mono">{props.day.day}</span>
        <span class="ml-auto text-[10px] font-mono text-gray-500">{kb(props.day.chars)}</span>
      </button>
      <Show when={props.open}>
        <div class="px-4 pb-4">
          <Show when={text.error}>
            <p class="text-[12px] text-red-300 font-mono">{String(text.error instanceof Error ? text.error.message : text.error)}</p>
          </Show>
          <Show when={text.loading && !text()}>
            <p class="text-[12px] text-gray-500">{t('Loading…')}</p>
          </Show>
          <Show when={!text.error && text()}>
            <Markdown text={text() ?? ''} />
          </Show>
        </div>
      </Show>
    </section>
  );
}
