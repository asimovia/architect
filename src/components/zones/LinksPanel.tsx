/**
 * LinksPanel — the project's links registry, two tabs.
 *
 * The registry is the project record `public/links.yaml` (a YAML body):
 *   - Internal: one entry per module — PROD url (+ provider), LOCAL url
 *     and the command that runs it locally. The cockpit never spawns; it
 *     shows the command so the operator can copy it.
 *   - Bookmarks: curated reading (docs, dashboards, the standard) under
 *     the top-level `bookmarks:` block of the same record.
 *
 * The record row comes from the project snapshot; its `rev` changes when
 * the record is edited, and `useRecord` re-reads on a new rev.
 */

import { For, Show, createMemo } from 'solid-js';
import { allModules, allRecords, clusterInfo } from '~/state/project';
import { uiStore, type LinksTab } from '~/state/ui';
import { useRecord } from '~/lib/use-record';
import { parseYaml, type YamlValue } from '~/lib/yaml-lite';
import { CopyButton } from '~/components/ui/CopyButton';
import { t } from '~/lib/i18n';
import { rich } from './rich';

const LINKS_RECORD = 'public/links.yaml';

interface LinksModule {
  id: string;
  prod?: { url?: string; provider?: string };
  local?: { url?: string; command?: string };
}

interface LinkBookmark {
  id: string;
  title: string;
  url?: string;
  notes?: string;
  tags?: string[];
}

type YamlMap = { [k: string]: YamlValue };

const asMap = (v: YamlValue | undefined): YamlMap | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v : null;
const asList = (v: YamlValue | undefined): YamlValue[] => (Array.isArray(v) ? v : []);
const asText = (v: YamlValue | undefined): string | undefined =>
  typeof v === 'string' && v.trim() ? v : undefined;

function parseLinks(body: string): { modules: LinksModule[]; bookmarks: LinkBookmark[] } {
  const root = asMap(parseYaml(body)) ?? {};
  const modules: LinksModule[] = [];
  for (const item of asList(root.modules)) {
    const m = asMap(item);
    const id = asText(m?.id);
    if (!m || !id) continue;
    const prod = asMap(m.prod);
    const local = asMap(m.local);
    modules.push({
      id,
      prod: prod ? { url: asText(prod.url), provider: asText(prod.provider) } : undefined,
      local: local ? { url: asText(local.url), command: asText(local.command) } : undefined,
    });
  }
  const bookmarks: LinkBookmark[] = [];
  asList(root.bookmarks).forEach((item, i) => {
    const b = asMap(item);
    if (!b) return;
    const id = asText(b.id) ?? `bm${i + 1}`;
    bookmarks.push({
      id,
      title: asText(b.title) ?? id,
      url: asText(b.url),
      notes: asText(b.notes),
      tags: asList(b.tags).filter((t): t is string => typeof t === 'string'),
    });
  });
  return { modules, bookmarks };
}

export default function LinksPanel() {
  const row = createMemo(() => allRecords().find((r) => r.id === LINKS_RECORD) ?? null);
  const file = useRecord(() => {
    const r = row();
    return r ? { id: r.id, rev: r.rev } : null;
  });
  const parsed = createMemo(() => {
    const body = file.body();
    if (!body) return { modules: [], bookmarks: [], error: null as string | null };
    try {
      return { ...parseLinks(body), error: null as string | null };
    } catch (e) {
      return { modules: [], bookmarks: [], error: String(e) };
    }
  });

  const modules = () => parsed().modules;
  const bookmarks = () => parsed().bookmarks;
  const loading = () => row() !== null && file.loading() && !file.record();
  const tab = () => uiStore.state.linksTab;
  const count = () => (tab() === 'internal' ? modules().length : bookmarks().length);
  const countLabel = (): string => {
    const n = count();
    if (tab() === 'internal') return n === 1 ? t('1 module') : t('{n} modules', { n });
    return n === 1 ? t('1 bookmark') : t('{n} bookmarks', { n });
  };

  return (
    <div class="flex-1 min-h-0 flex flex-col">
      <header class="px-6 pt-6 pb-3 border-b border-gray-800/60 flex items-center gap-3 flex-shrink-0">
        <div class="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
          <svg class="w-4 h-4 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" />
          </svg>
        </div>
        <div>
          <h1 class="text-base font-semibold text-gray-100">{t('Links')}</h1>
          <p class="text-xs text-gray-500">
            {tab() === 'internal' ? t('Deployment registry') : t('Curated project reading')} ·{' '}
            <code class="font-mono text-sky-300/80">{LINKS_RECORD}</code>
          </p>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <div class="flex items-center gap-1 mr-1" role="tablist" aria-label={t('Links tabs')}>
            <TabButton id="internal" label={t('Internal')} active={tab()} />
            <TabButton id="bookmarks" label={t('Bookmarks')} active={tab()} />
          </div>
          <Show when={count() > 0}>
            <span class="text-[10px] font-mono uppercase tracking-wider text-gray-500">
              {countLabel()}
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
          <Show when={parsed().error}>
            <ErrorNotice error={parsed().error!} />
          </Show>
          <Show when={loading()}>
            <p class="text-sm text-gray-500">{t('Loading links…')}</p>
          </Show>

          <Show when={tab() === 'internal'}>
            <Show when={!loading() && modules().length === 0 && !parsed().error}>
              <EmptyNotice />
            </Show>
            <ul class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <For each={modules()}>
                {(m) => <ModuleCard mod={m} />}
              </For>
            </ul>
          </Show>

          <Show when={tab() === 'bookmarks'}>
            <Show when={!loading() && bookmarks().length === 0 && !parsed().error}>
              <BookmarksEmptyNotice />
            </Show>
            <ul class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <For each={bookmarks()}>
                {(b) => <BookmarkCard bookmark={b} />}
              </For>
            </ul>
          </Show>
        </div>
      </div>
    </div>
  );
}

function TabButton(props: { id: LinksTab; label: string; active: LinksTab }) {
  const on = () => props.active === props.id;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on()}
      onClick={() => uiStore.setLinksTab(props.id)}
      class={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
        on()
          ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
          : 'border-transparent text-gray-500 hover:text-gray-200 hover:border-gray-700'
      }`}
    >
      {props.label}
    </button>
  );
}

/** One curated bookmark. Flat on purpose — a bookmark is a title, a
 *  destination and (optionally) why it is worth opening. */
function BookmarkCard(props: { bookmark: LinkBookmark }) {
  const href = () => props.bookmark.url?.trim() || null;
  return (
    <li class="rounded-lg border border-gray-800/60 bg-gray-900/30 px-3 py-2.5 flex flex-col gap-1.5">
      <header class="flex items-center gap-2 min-w-0">
        <span class="text-[12px] font-medium text-gray-100 truncate">
          {props.bookmark.title || href()}
        </span>
        <For each={props.bookmark.tags ?? []}>
          {(t) => (
            <span class="font-mono text-[9px] text-gray-500 uppercase tracking-wider shrink-0">{t}</span>
          )}
        </For>
      </header>

      <Show when={href()}>
        <a
          href={href()!}
          target="_blank"
          rel="noopener noreferrer"
          class="block px-2 py-1 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-200 font-mono text-[11px] truncate transition-colors"
          title={href()!}
        >
          ↗ {href()}
        </a>
      </Show>

      <Show when={props.bookmark.notes}>
        <p class="text-[11px] text-gray-500 leading-snug">{props.bookmark.notes}</p>
      </Show>
    </li>
  );
}

function BookmarksEmptyNotice() {
  return (
    <div class="rounded-lg border border-gray-800/70 bg-gray-900/40 px-5 py-6 text-sm text-gray-400">
      <p class="mb-2">{t('No bookmarks yet.')}</p>
      <p class="text-[12px] text-gray-500 mb-3">
        {rich(t("Bookmarks are the project's curated reading — docs, dashboards, the standard — as opposed to the operational URLs on the {tab} tab. They live in the same {record} record, under a top-level {block} block:"), {
          tab: <strong class="text-gray-400">{t('Internal')}</strong>,
          record: <code class="font-mono text-sky-300/80">{LINKS_RECORD}</code>,
          block: <code class="font-mono text-sky-300/80">bookmarks:</code>,
        })}
      </p>
      <pre class="text-[11px] font-mono text-gray-300 bg-gray-950/70 border border-gray-800/70 rounded-md px-3 py-2 whitespace-pre-wrap">{`bookmarks:
  - title: The MeshKore standard
    url: https://meshkore.com/standard
    notes: The cross-cluster contract
  - title: Cloudflare dashboard
    url: https://dash.cloudflare.com
    tags: [ops]`}</pre>
    </div>
  );
}

function ModuleCard(props: { mod: LinksModule }) {
  // Compact card: module id, prod URL + provider, local URL + run
  // command. Empty slots render nothing.
  const prodHref = () => props.mod.prod?.url?.trim() || null;
  const localHref = () => props.mod.local?.url?.trim() || null;
  const localCmd = () => props.mod.local?.command?.trim() || null;
  const provider = () => props.mod.prod?.provider?.trim() || null;

  return (
    <li class="rounded-lg border border-gray-800/60 bg-gray-900/30 px-3 py-2.5 flex flex-col gap-1.5">
      <header class="flex items-center gap-2">
        <span class="font-mono text-[10px] text-sky-300/90 bg-sky-500/10 border border-sky-500/25 rounded px-1.5 py-0.5 uppercase tracking-wider flex-shrink-0">
          {props.mod.id}
        </span>
        <Show when={provider()}>
          <span class="font-mono text-[9px] text-gray-500 uppercase tracking-wider">
            {provider()}
          </span>
        </Show>
      </header>

      <Show when={prodHref()}>
        <a
          href={prodHref()!}
          target="_blank"
          rel="noopener noreferrer"
          class="block px-2 py-1 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-200 font-mono text-[11px] truncate transition-colors"
          title={prodHref()!}
        >
          ↗ {prodHref()}
        </a>
      </Show>

      <Show when={localHref()}>
        <a
          href={localHref()!}
          target="_blank"
          rel="noopener noreferrer"
          class="block px-2 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-200 font-mono text-[11px] truncate transition-colors"
          title={localHref()!}
        >
          ⌂ {localHref()}
        </a>
      </Show>

      <Show when={localCmd()}>
        <CommandBlock cmd={localCmd()!} />
      </Show>

      <Show when={!prodHref() && !localHref() && !localCmd()}>
        <p class="text-[11px] text-gray-600 italic">{t('No links yet.')}</p>
      </Show>
    </li>
  );
}

function CommandBlock(props: { cmd: string }) {
  return (
    <div class="flex items-center gap-2 rounded border border-gray-800/60 bg-gray-950/60 px-2 py-1">
      <code class="flex-1 min-w-0 text-[10px] font-mono text-gray-400 truncate" title={props.cmd}>
        {props.cmd}
      </code>
      <CopyButton
        text={() => props.cmd}
        copiedLabel={t('copied')}
        class="text-[9px] font-mono uppercase tracking-wider text-gray-500 hover:text-emerald-300 flex-shrink-0"
      />
    </div>
  );
}

function ErrorNotice(props: { error: string }) {
  return (
    <div class="rounded-lg border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-200 mb-4">
      <p class="font-semibold mb-1">{t("Couldn't parse the links registry.")}</p>
      <p class="text-red-300/80 font-mono text-[12px]">{props.error}</p>
    </div>
  );
}

function EmptyNotice() {
  // The example is prefilled with this project's module ids.
  const example = createMemo(() => {
    const codeModules = allModules().filter((m) => m.kind !== 'area');
    const first = codeModules[0];
    const clusterId = clusterInfo()?.id ?? 'your-cluster';
    if (!first) {
      return `version: 1
modules:
  - id: <your-module>          # match a module id
    prod:
      url: https://<your-domain>
      provider: cloudflare-pages
      project: ${clusterId}-<module>
    local:
      url: http://localhost:8788
      command: <how you run it locally>
    repo:
      branch: main`;
    }
    return `version: 1
modules:
  - id: ${first.id}
    prod:
      url: https://<your-domain>
      provider: cloudflare-pages
      project: ${clusterId}-${first.id}
    local:
      url: http://localhost:8788
      command: <how you run it locally>
    repo:
      branch: main`;
  });

  const declared = createMemo(() =>
    allModules().filter((m) => m.kind !== 'area').map((m) => m.id),
  );

  return (
    <div class="rounded-lg border border-gray-800/70 bg-gray-900/40 px-5 py-6 text-sm text-gray-400">
      <p class="mb-2">{t('No links declared yet.')}</p>
      <p class="text-[12px] text-gray-500 mb-3">
        {rich(t('Add a {record} record with one block per module. Minimal example'), {
          record: <code class="font-mono text-sky-300/80">{LINKS_RECORD}</code>,
        })}
        <Show when={declared().length > 0}>
          {' '}{t("— prefilled with this cluster's modules")}
        </Show>:
      </p>
      <pre class="text-[11px] font-mono text-gray-300 bg-gray-950/70 border border-gray-800/70 rounded-md px-3 py-2 whitespace-pre-wrap">{example()}</pre>
      <Show when={declared().length > 0}>
        <p class="text-[11px] text-gray-500 mt-3">
          {t('Modules declared in this project:')}{' '}
          <For each={declared()}>
            {(id, idx) => (
              <>
                <code class="font-mono text-sky-300/90">{id}</code>
                <Show when={idx() < declared().length - 1}>{', '}</Show>
              </>
            )}
          </For>
          .{' '}{t('Add a block per module you want to surface here.')}
        </p>
      </Show>
    </div>
  );
}

