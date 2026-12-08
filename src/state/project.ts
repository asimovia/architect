/**
 * state/project.ts — reactive mirror of the active project's store
 * (standard v43 §46), composed from `/project` queries.
 *
 * One snapshot per project: cluster config + modules + tasks +
 * initiatives + docs + records (rows only — bodies are read on demand
 * with `show`, see `lib/use-record`). Components subscribe through the
 * selectors at the bottom and re-render automatically.
 *
 * Refresh strategy:
 *   - `refreshNow()` composes the snapshot from six parallel reads.
 *   - The change feed polls `GET /project/history?since=<seq>` for the
 *     active project; any new change refreshes the snapshot (debounced)
 *     and tells the registered listener which tables moved.
 *   - A project the tool cannot open (`not_migrated` / `unpinned_tool`)
 *     is not an outage: the slice keeps the error AND the daemon's `fix`
 *     so the boot screen can show the operator what to run.
 *
 * Every slice is keyed by the project key (daemonStore.activeId), so a
 * switch never shows another project's rows.
 */

import { orderInitiatives } from '~/lib/initiative-order';
import { createStore, produce } from 'solid-js/store';
import { createMemo, createEffect, createRoot, createSignal, untrack } from 'solid-js';
import type {
  ChatConvSummary,
  DaemonClient,
  DocRow,
  InitiativeRow,
  LiveTaskEntry,
  ModuleRow,
  ProjectResult,
  QueryResult,
  RecordRow,
  TaskRow,
} from '~/lib/daemon-client';
import { chatStore } from '~/state/chat';

export type { DocRow, InitiativeRow, ModuleRow, RecordRow, TaskRow } from '~/lib/daemon-client';
import { log } from '~/lib/log';

/** The `cluster` config entry — the project's identity and settings. */
export interface ClusterConfig {
  id?: string;
  name?: string;
  type?: string;
  description?: string;
  [k: string]: unknown;
}

export interface ProjectSnapshot {
  cluster: ClusterConfig | null;
  modules: ModuleRow[];
  tasks: TaskRow[];
  initiatives: InitiativeRow[];
  docs: DocRow[];
  records: RecordRow[];
  generated_at: string;
}

interface ProjectSlice {
  snapshot: ProjectSnapshot | null;
  lastRefresh: string | null;
  refreshing: boolean;
  error: string | null;
  /** What the operator must run before this project can be read. */
  fix: string | null;
}

const emptySlice: ProjectSlice = {
  snapshot: null,
  lastRefresh: null,
  refreshing: false,
  error: null,
  fix: null,
};

interface ProjectStoreInternal extends ProjectSlice {
  byCluster: Record<string, ProjectSlice>;
}

const initial: ProjectStoreInternal = { byCluster: {}, ...emptySlice };

const [state, setState] = createStore<ProjectStoreInternal>(initial);

const refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
const inFlight = new Map<string, Promise<void>>();

// Active project pointer — set by cluster-bind / project-switch whenever
// daemonStore's activeId changes. Cached here (not imported from
// daemonStore) to keep this store a leaf.
let activeClusterKey: string | null = null;

function syncFacade(): void {
  const slice = activeClusterKey ? state.byCluster[activeClusterKey] ?? emptySlice : emptySlice;
  setState({
    snapshot: slice.snapshot,
    lastRefresh: slice.lastRefresh,
    refreshing: slice.refreshing,
    error: slice.error,
    fix: slice.fix,
  });
}

function writeSlice(key: string, patch: Partial<ProjectSlice>): void {
  setState('byCluster', key, (prev) => ({ ...(prev ?? emptySlice), ...patch }));
  if (key === activeClusterKey) syncFacade();
}

type ReadFailure = Extract<ProjectResult<unknown>, { ok: false }>;

function parseCluster(text: string): ClusterConfig | null {
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as ClusterConfig) : null;
  } catch {
    return null;
  }
}

/** Compose one snapshot from the store. The first failing read wins. */
async function readSnapshot(
  client: DaemonClient,
  signal: AbortSignal,
): Promise<{ ok: true; snapshot: ProjectSnapshot } | ReadFailure> {
  const [tasks, initiatives, modules, docs, records, cluster] = await Promise.all([
    client.projectQuery('tasks', {}, {}, signal),
    client.projectQuery('initiatives', {}, {}, signal),
    client.projectQuery('modules', {}, {}, signal),
    client.projectQuery('docs', {}, {}, signal),
    client.projectQuery('records', {}, {}, signal),
    client.projectConfigGet('cluster', signal),
  ]);
  for (const r of [tasks, initiatives, modules, docs, records]) if (!r.ok) return r;
  // A project without a `cluster` config entry is legitimate: no identity yet.
  if (!cluster.ok && cluster.failure !== 'rule' && cluster.failure !== 'not_found') return cluster;
  const rows = <T,>(r: ProjectResult<QueryResult<T>>): T[] => (r.ok ? r.data.results : []);
  return {
    ok: true,
    snapshot: {
      cluster: cluster.ok ? parseCluster(cluster.data) : null,
      tasks: rows(tasks),
      initiatives: rows(initiatives),
      modules: rows(modules),
      docs: rows(docs),
      records: rows(records),
      generated_at: new Date().toISOString(),
    },
  };
}

async function doRefresh(client: DaemonClient, key: string): Promise<void> {
  // A-BOOT-01 — retry a failed read a couple of times with a short
  // backoff before surfacing the error: a single transient drop (TLS
  // hiccup, daemon mid-restart) must not leave the boot gate hanging.
  writeSlice(key, { refreshing: true, error: null });
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 400 * attempt));
    // FC-2 — short per-attempt timeout so a stalled keep-alive socket
    // fails fast and the retry runs on a fresh connection.
    const res = await readSnapshot(client, AbortSignal.timeout(6000));
    if (res.ok) {
      consecutiveFail.set(key, 0);
      writeSlice(key, {
        snapshot: res.snapshot,
        lastRefresh: new Date().toISOString(),
        refreshing: false,
        error: null,
        fix: null,
      });
      return;
    }
    if (res.failure === 'setup') {
      // Not an outage — retrying cannot help, the operator has to act.
      writeSlice(key, { refreshing: false, error: res.error, fix: res.fix ?? null });
      return;
    }
    lastErr = res.error;
    log.warn('project.refresh attempt failed', { cluster: key, attempt, status: res.status });
  }
  writeSlice(key, { refreshing: false, error: lastErr, fix: null });
  // After FAIL_THRESHOLD full retry-cycles on the ACTIVE project, hand it
  // to the reconnect flow (OfflinePanel), which re-probes /health and
  // re-attaches the moment the daemon answers.
  const n = (consecutiveFail.get(key) ?? 0) + 1;
  consecutiveFail.set(key, n);
  if (key === activeClusterKey && n >= FAIL_THRESHOLD) {
    consecutiveFail.set(key, 0);
    disconnectHandler?.(key);
  }
}

/** "This project is unreachable" sink, registered by the app so this
 *  store never imports the daemon store. */
type DisconnectHandler = (key: string) => void;
let disconnectHandler: DisconnectHandler | null = null;
function setDisconnectHandler(fn: DisconnectHandler | null): void {
  disconnectHandler = fn;
}

const consecutiveFail = new Map<string, number>();
const FAIL_THRESHOLD = 2;

/**
 * AX7 (UX-F4) — paint from the persistent boot cache. Refuses to write
 * over a slice that already holds anything: stale must never overwrite
 * fresh. `lastRefresh` stays null so nothing reads this as a refresh.
 */
function hydrateFromCache(key: string, snapshot: ProjectSnapshot): boolean {
  if (state.byCluster[key]?.snapshot) return false;
  writeSlice(key, { snapshot, lastRefresh: null, error: null, fix: null });
  return true;
}

/** Debounced per-project refresh. Calls in a burst coalesce. */
function refresh(client: DaemonClient, key: string): Promise<void> {
  const existing = refreshTimers.get(key);
  if (existing) clearTimeout(existing);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      refreshTimers.delete(key);
      const running = inFlight.get(key);
      const next = running ? running.then(() => doRefresh(client, key)) : doRefresh(client, key);
      inFlight.set(key, next.finally(() => {
        if (inFlight.get(key) === next) inFlight.delete(key);
      }));
      next.finally(resolve);
    }, 200);
    refreshTimers.set(key, timer);
  });
}

/** Force-refresh, bypassing the debounce. */
function refreshNow(client: DaemonClient, key: string): Promise<void> {
  const timer = refreshTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    refreshTimers.delete(key);
  }
  const running = inFlight.get(key);
  if (running) return running;
  const p = doRefresh(client, key).finally(() => {
    if (inFlight.get(key) === p) inFlight.delete(key);
  });
  inFlight.set(key, p);
  return p;
}

/** Run one write against project `key` and reconcile: success and a 409
 *  conflict both reload the snapshot (a conflict means the rows on screen
 *  are stale; the reloaded rev is what the next attempt must send). */
async function applyWrite<T>(
  client: DaemonClient,
  key: string,
  write: Promise<ProjectResult<T>>,
): Promise<ProjectResult<T>> {
  const res = await write;
  if (res.ok || res.failure === 'conflict') void refreshNow(client, key);
  return res;
}

/** Point the facade at `key`. */
function setActiveCluster(key: string | null): void {
  activeClusterKey = key;
  resetTaskConvMap();
  syncFacade();
}

/** AX18 — point the facade at the switch TARGET synchronously, before any
 *  network runs. A fresh key has no slice → the facade goes empty → the
 *  boot gate paints its loader instead of the previous project's rows. A
 *  known key keeps its in-memory slice and is flagged refreshing. */
function beginSwitch(key: string): void {
  activeClusterKey = key;
  resetTaskConvMap();
  setActiveLiveTasks([]);
  const slice = state.byCluster[key];
  if (!slice) {
    setState('byCluster', key, { ...emptySlice, refreshing: true });
  } else {
    setState('byCluster', key, 'refreshing', true);
  }
  syncFacade();
}

/** Drop one project's snapshot (the Forget action). */
function clearForCluster(key: string): void {
  // SDEL1 — a Solid store MERGES an object returned from a setter, so
  // rebuilding without the key deleted nothing; `produce` + delete does.
  setState('byCluster', produce((d) => { delete d[key]; }));
  const t = refreshTimers.get(key);
  if (t) { clearTimeout(t); refreshTimers.delete(key); }
  inFlight.delete(key);
  feedSeq.delete(key);
  if (key === activeClusterKey) syncFacade();
}

/** Drop EVERY snapshot. Called on app unmount. */
function clearAll(): void {
  for (const [, t] of refreshTimers) clearTimeout(t);
  refreshTimers.clear();
  inFlight.clear();
  feedSeq.clear();
  activeClusterKey = null;
  setState(initial);
}

/** Wipe the active project's slice. */
function clear(): void {
  if (activeClusterKey) clearForCluster(activeClusterKey);
}

// ── change feed ───────────────────────────────────────────────────────
// The store journals every record change with a growing sequence number.
// Polling `history?since=<seq>` is the project's change notification:
// cheap when nothing moved, and it names the tables that did.
//
// The starting point is the last change of the most recently updated
// record in the snapshot — a lower bound of the journal head that costs
// one small read instead of the whole journal. Anything after it is at
// most a handful of rows, and a spurious first refresh is harmless.

const CHANGE_FEED_MS = 3000;
export type ProjectSource = () => { client: DaemonClient | null; activeId: string | null };
/** Called with the set of tables that changed in the active project. */
export type ProjectChangeListener = (tables: Set<string>) => void;
const feedSeq = new Map<string, number>();
let feedTimer: ReturnType<typeof setInterval> | null = null;
let feedBusy = false;

function newestRow(snap: ProjectSnapshot): string | null {
  let best: { id: string; updated: string } | null = null;
  const lists: Array<Array<{ id: string; updated: string | null }>> = [
    snap.tasks, snap.initiatives, snap.modules, snap.docs, snap.records,
  ];
  for (const list of lists) {
    for (const r of list) {
      const u = r.updated ?? '';
      if (!best || u > best.updated) best = { id: r.id, updated: u };
    }
  }
  return best?.id ?? null;
}

async function feedTick(source: ProjectSource, onChange: ProjectChangeListener): Promise<void> {
  const { client, activeId } = source();
  if (!client || !activeId) return;
  const snap = state.byCluster[activeId]?.snapshot;
  if (!snap) return;
  let seq = feedSeq.get(activeId);
  if (seq === undefined) {
    const ref = newestRow(snap);
    const head = ref ? await client.projectHistory({ ref }) : null;
    if (source().activeId !== activeId) return;
    seq = head && head.ok ? head.data.last_seq : 0;
    feedSeq.set(activeId, seq);
  }
  const res = await client.projectHistory({ since: seq });
  if (source().activeId !== activeId || !res.ok) return;
  if (res.data.results.length === 0) return;
  feedSeq.set(activeId, res.data.last_seq);
  const tables = new Set(res.data.results.map((r) => r.tbl));
  void refresh(client, activeId);
  onChange(tables);
}

function startChangeFeed(source: ProjectSource, onChange: ProjectChangeListener): void {
  if (feedTimer !== null) return;
  feedTimer = setInterval(() => {
    if (feedBusy) return;
    feedBusy = true;
    void feedTick(source, onChange).finally(() => { feedBusy = false; });
  }, CHANGE_FEED_MS);
}

function stopChangeFeed(): void {
  if (feedTimer !== null) {
    clearInterval(feedTimer);
    feedTimer = null;
  }
}

// ── live-task overlay poll ────────────────────────────────────────────
// Poll the active project's live-task overlay so the roadmap shows a
// loader on each task a subagent is working on RIGHT NOW, even if a
// conv.* WS event was missed. Cleared on switch to avoid a flash of the
// previous project's live set.
const LIVE_TASK_POLL_MS = 2500;
let liveTaskTimer: ReturnType<typeof setInterval> | null = null;

function startLiveTaskPoll(source: ProjectSource): void {
  if (liveTaskTimer !== null) return;
  let lastProject: string | null = null;
  liveTaskTimer = setInterval(() => {
    const { client, activeId } = source();
    if (!client || !activeId) {
      setActiveLiveTasks([]);
      lastProject = null;
      return;
    }
    if (activeId !== lastProject) {
      setActiveLiveTasks([]);
      lastProject = activeId;
    }
    void client.liveTasks().then((r) => {
      if (source().activeId !== activeId) return;
      if (r.ok) setActiveLiveTasks(r.data.tasks ?? []);
    });
  }, LIVE_TASK_POLL_MS);
}

function stopLiveTaskPoll(): void {
  if (liveTaskTimer !== null) {
    clearInterval(liveTaskTimer);
    liveTaskTimer = null;
  }
}

export const projectStore = {
  state,
  refresh,
  refreshNow,
  applyWrite,
  beginSwitch,
  hydrateFromCache,
  clear,
  clearForCluster,
  clearAll,
  setActiveCluster,
  setActiveLiveTasks,
  setDisconnectHandler,
  startChangeFeed,
  stopChangeFeed,
  startLiveTaskPoll,
  stopLiveTaskPoll,
};

// ── Derived selectors (read from the facade = active project) ─────────

export const allTasks = createMemo<TaskRow[]>(() => state.snapshot?.tasks ?? []);

/** Roadmap order: the curated `next` chain and `wall_order` (in `extra`). */
export const allInitiatives = createMemo<InitiativeRow[]>(() => {
  const counts: Record<string, number> = {};
  for (const t of allTasks()) if (t.initiative) counts[t.initiative] = (counts[t.initiative] ?? 0) + 1;
  return orderInitiatives(state.snapshot?.initiatives ?? [], counts);
});

export const allModules = createMemo<ModuleRow[]>(() => state.snapshot?.modules ?? []);

export const allDocs = createMemo<DocRow[]>(() => state.snapshot?.docs ?? []);

export const allRecords = createMemo<RecordRow[]>(() => state.snapshot?.records ?? []);

export const clusterInfo = createMemo<ClusterConfig | null>(() => state.snapshot?.cluster ?? null);

/** True iff the project has no initiatives AND no tasks. */
export const isProjectEmpty = createMemo<boolean>(() =>
  allInitiatives().length === 0 && allTasks().length === 0,
);

// ── Live activity selectors ──────────────────────────────────────────
// What is live right now, across rail, roadmap and chat: conv summaries
// from GET /chat/snapshot + WS conv.* events, unioned with the polled
// /roadmap/live overlay.

const allConvs = createMemo<ChatConvSummary[]>(
  () => Object.values(chatStore.state.convs),
);

/** Conv id → list of child conv ids it's waiting on. */
export const waitingByConv = createMemo<Record<string, string[]>>(() => {
  const out: Record<string, string[]> = {};
  for (const c of allConvs()) {
    if (c.waiting_on && c.waiting_on.length > 0) out[c.conv] = c.waiting_on;
  }
  return out;
});

const [liveOverlay, setLiveOverlay] = createSignal<LiveTaskEntry[]>([]);
function setActiveLiveTasks(entries: LiveTaskEntry[]): void {
  setLiveOverlay(Array.isArray(entries) ? entries : []);
}

/** Task ids currently being worked on by a live conv, regardless of the
 *  task's stored status. */
export const activeTaskIds = createMemo<Set<string>>(() => {
  const s = new Set<string>();
  for (const c of allConvs()) {
    if (c.live && c.task_id) s.add(c.task_id);
  }
  for (const e of liveOverlay()) if (e.task_id) s.add(e.task_id);
  return s;
});

/** Live entries grouped by initiative id. */
export const activeEntriesByInitiative = createMemo<Record<string, ChatConvSummary[]>>(() => {
  const out: Record<string, ChatConvSummary[]> = {};
  const seen = new Set<string>();
  for (const c of allConvs()) {
    if (!c.live || !c.initiative_id) continue;
    (out[c.initiative_id] ??= []).push(c);
    seen.add(c.conv);
  }
  for (const e of liveOverlay()) {
    if (!e.initiative_id || seen.has(e.conv)) continue;
    (out[e.initiative_id] ??= []).push({
      conv: e.conv,
      agent_id: e.agent_id,
      agent_type: null,
      parent_conv: null,
      initiative_id: e.initiative_id,
      task_id: e.task_id,
      archived: false,
      archived_at: null,
      archived_by: null,
      live: true,
      coordinating: false,
      waiting_on: [],
      created_at: '',
      last_activity_at: '',
      msg_count: 0,
    });
  }
  return out;
});

/** task id → label of the agent working on it right now. */
export const activeAgentByTask = createMemo<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  for (const c of allConvs()) {
    if (!c.live || !c.task_id) continue;
    out[c.task_id] = c.agent_id || c.conv;
  }
  for (const e of liveOverlay()) {
    if (e.task_id && !out[e.task_id]) out[e.task_id] = e.agent_id || e.conv;
  }
  return out;
});

/** Member id → non-archived convs bound to it (the roster's "N live"). */
export const instancesByMember = createMemo<Record<string, number>>(() => {
  const out: Record<string, number> = {};
  for (const c of allConvs()) {
    if (c.archived || !c.member) continue;
    out[c.member] = (out[c.member] ?? 0) + 1;
  }
  return out;
});

// ── task → conv association (Queue wall summaries) ───────────────────
// The daemon clears a conv's `task_id` once the task completes, so a
// live-only lookup loses the link the moment we most want it. We keep
// the association for the session; reset on project switch.
const [taskConvMap, setTaskConvMap] = createStore<Record<string, string>>({});
createRoot(() => {
  createEffect(() => {
    const convs = allConvs();
    // A task can have more than one conv (retries). Pick ONE per task
    // deterministically (live first, then greatest conv id) and write
    // only diffs, reading the map untracked so our writes cannot
    // re-trigger this effect.
    const desired = new Map<string, { conv: string; live: boolean }>();
    for (const c of convs) {
      if (!c.task_id || !c.conv) continue;
      const cur = desired.get(c.task_id);
      if (
        !cur ||
        (c.live && !cur.live) ||
        (!!c.live === cur.live && c.conv > cur.conv)
      ) {
        desired.set(c.task_id, { conv: c.conv, live: !!c.live });
      }
    }
    untrack(() => {
      for (const [taskId, { conv }] of desired) {
        if (taskConvMap[taskId] !== conv) setTaskConvMap(taskId, conv);
      }
    });
  });
});
function resetTaskConvMap(): void {
  setTaskConvMap(() => ({}));
}
/** Conv that worked (or is working) a given task this session, if known. */
export function convForTask(taskId: string): string | undefined {
  return taskConvMap[taskId];
}
