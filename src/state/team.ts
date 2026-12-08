/**
 * state/team.ts — reactive mirror of the project's team (members + their
 * live state), read from the project store.
 *
 *  - `hydrate(client)` reads `/project/agents`: every member row with its
 *    live status. Re-run by the project change feed when `members` moves.
 *  - `detail(client, id)` reads the whole member record (`show <id>`: the
 *    init-prompt body, `rev`) and caches it under `details[id]`.
 *  - Writes go through `meshkore.py new | set | delete` on `POST /project`. A save
 *    carries the `rev` it was read at; a 409 (changed since) re-reads the
 *    roster and the record so the editor shows the current version.
 *  - The external-access bearer token is never stored in the project: it
 *    is only known in this tab after `/team/<id>/token/rotate` minted it,
 *    and lives in memory only.
 *
 * Per-cluster: `bindCluster` resets the store on project switch so one
 * project's roster never bleeds into another; every write is epoch-guarded.
 */

import { createStore } from 'solid-js/store';
import { log } from '~/lib/log';
import { captureClusterEpoch, isCurrentEpoch } from '~/lib/swap-guard';
import type {
  AgentStateRow,
  DaemonClient,
  DaemonEvent,
  ProjectFields,
  ShownRecord,
} from '~/lib/daemon-client';

/** One roster entry: the member row plus its live state. */
export type TeamMember = AgentStateRow;

/** Outcome of a roster write. `conflict` means the member changed since the
 *  editor read it — the store has already re-read it. */
export type TeamWriteResult =
  | { ok: true; id: string }
  | { ok: false; conflict: boolean; error: string };

interface TeamStoreState {
  /** Roster, sorted by display name. */
  list: TeamMember[];
  /** Lazy-loaded member records (body + rev), keyed by member id. */
  details: Record<string, ShownRecord>;
  /** Bearer tokens minted in this tab, keyed by member id. Memory only. */
  tokens: Record<string, string>;
  /** True once the first hydration round-trip completed for this cluster. */
  hydrated: boolean;
  /** True while a hydrate() is in flight (drives the roster spinner). */
  loading: boolean;
  /** Last hydrate error message, or null. */
  error: string | null;
  /** Member id highlighted briefly after create. */
  recentlyCreated: string | null;
  /** TEG-3 — member id → ms timestamp of the last team.request.* event.
   *  Drives the "external activity" pulse on the roster card. */
  requestPulse: Record<string, number>;
}

const EMPTY: TeamStoreState = {
  list: [],
  details: {},
  tokens: {},
  hydrated: false,
  loading: false,
  error: null,
  recentlyCreated: null,
  requestPulse: {},
};

const [state, setState] = createStore<TeamStoreState>({ ...EMPTY });

let activeCluster: string | null = null;

function bindCluster(clusterId: string | null): void {
  if (activeCluster === clusterId) return;
  activeCluster = clusterId;
  setState({ ...EMPTY, details: {}, tokens: {}, requestPulse: {} });
}

/** The name a member is shown under. */
export function memberName(m: { id: string; title?: string | null } | undefined | null): string {
  if (!m) return '';
  return (m.title ?? '').trim() || m.id;
}

function sortByName(members: TeamMember[]): TeamMember[] {
  return [...members].sort((a, b) => memberName(a).localeCompare(memberName(b)));
}

/** Read the roster. Idempotent. Epoch-guarded: a response for project A
 *  that lands after a switch to B is dropped. */
async function hydrate(client: DaemonClient): Promise<void> {
  const epoch = captureClusterEpoch();
  setState('loading', true);
  const res = await client.projectAgents();
  if (!isCurrentEpoch(epoch)) {
    log.debug('[swap-guard] dropping stale team roster');
    return;
  }
  if (res.ok) {
    setState({ list: sortByName(res.data.agents ?? []), hydrated: true, loading: false, error: null });
    // Drop cached records whose rev moved, so editors re-read them.
    for (const m of state.list) {
      const d = state.details[m.id];
      if (d && d.rev !== m.rev) setState('details', m.id, undefined as unknown as ShownRecord);
    }
    return;
  }
  setState({ list: [], hydrated: true, loading: false, error: res.error || 'Failed to load the team.' });
  log.warn('teamStore.hydrate failed', { status: res.status, failure: res.failure });
}

/** Read one member's whole record (body + rev). Cached per rev. */
async function detail(client: DaemonClient, id: string, force = false): Promise<ShownRecord | null> {
  const cached = state.details[id];
  if (!force && cached && cached.rev === get(id)?.rev) return cached;
  const epoch = captureClusterEpoch();
  const res = await client.projectShow(id);
  if (!res.ok) {
    log.warn('teamStore.detail failed', { id, status: res.status });
    return null;
  }
  // Member ids collide across projects — a late read must not populate
  // another project's cache.
  if (!isCurrentEpoch(epoch)) return null;
  setState('details', id, res.data);
  return res.data;
}

/** Look up a member from the roster. */
function get(id: string | null | undefined): TeamMember | undefined {
  if (!id) return undefined;
  return state.list.find((m) => m.id === id);
}

/** Lower-case slug for a new member id. */
export function memberSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function uniqueId(base: string): string {
  const root = base || 'member';
  if (!get(root)) return root;
  for (let i = 2; ; i++) {
    const id = `${root}-${i}`;
    if (!get(id)) return id;
  }
}

function markCreated(id: string): void {
  setState('recentlyCreated', id);
  setTimeout(() => {
    if (state.recentlyCreated === id) setState('recentlyCreated', null);
  }, 8000);
}

// ── Mutations ───────────────────────────────────────────────────────

/** Create a member. `fields.id` is minted from the title when absent. */
async function create(client: DaemonClient, fields: ProjectFields): Promise<TeamWriteResult> {
  const title = typeof fields.title === 'string' ? fields.title : '';
  const id = typeof fields.id === 'string' && fields.id ? fields.id : uniqueId(memberSlug(title));
  const epoch = captureClusterEpoch();
  const res = await client.projectNew('members', { ...fields, id });
  if (!res.ok) return { ok: false, conflict: res.failure === 'conflict', error: res.error };
  if (!isCurrentEpoch(epoch)) return { ok: true, id };
  await hydrate(client);
  markCreated(id);
  return { ok: true, id };
}

/** The whole member under a new id. */
async function duplicate(client: DaemonClient, id: string): Promise<TeamWriteResult> {
  const src = get(id);
  const rec = await detail(client, id);
  if (!src || !rec) return { ok: false, conflict: false, error: 'That member no longer exists.' };
  const copyId = uniqueId(`${id}-copy`);
  return create(client, {
    id: copyId,
    title: `${memberName(src)} (copy)`,
    client: src.client,
    provider: src.provider,
    model: src.model,
    effort: src.effort,
    context: src.context ?? [],
    exposure: 'internal',
    body: rec.body ?? '',
  });
}

/** Change fields of a member read at `rev`. On a conflict the roster and
 *  the record are re-read, and the result says so. */
async function update(
  client: DaemonClient,
  id: string,
  fields: ProjectFields,
  rev: number,
): Promise<TeamWriteResult> {
  const epoch = captureClusterEpoch();
  const res = await client.projectSet(id, fields, rev);
  if (!isCurrentEpoch(epoch)) return res.ok ? { ok: true, id } : { ok: false, conflict: false, error: res.error };
  if (res.ok || res.failure === 'conflict') {
    await hydrate(client);
    await detail(client, id, /*force*/ true);
  }
  if (!res.ok) return { ok: false, conflict: res.failure === 'conflict', error: res.error };
  if (fields.exposure === 'internal') setState('tokens', id, undefined as unknown as string);
  return { ok: true, id };
}

/** Delete a member read at `rev`. `dangling` lists the records that still
 *  point at it (`<table> <id>.<column>`) for the operator to fix. */
async function remove(
  client: DaemonClient,
  id: string,
): Promise<{ ok: true; dangling: string[] } | { ok: false; conflict: boolean; error: string }> {
  const rev = state.details[id]?.rev ?? get(id)?.rev;
  if (rev === undefined) return { ok: false, conflict: false, error: 'That member no longer exists.' };
  const epoch = captureClusterEpoch();
  const res = await client.projectRemove(id, rev);
  if (!isCurrentEpoch(epoch)) return res.ok ? { ok: true, dangling: res.data.dangling ?? [] } : { ok: false, conflict: false, error: res.error };
  if (res.ok || res.failure === 'conflict') await hydrate(client);
  if (!res.ok) return { ok: false, conflict: res.failure === 'conflict', error: res.error };
  setState('details', id, undefined as unknown as ShownRecord);
  setState('tokens', id, undefined as unknown as string);
  return { ok: true, dangling: res.data.dangling ?? [] };
}

/** One line for what a delete left behind, or null when nothing did. */
export function danglingText(dangling: readonly string[]): string | null {
  if (dangling.length === 0) return null;
  const shown = dangling.slice(0, 5).join(', ');
  const more = dangling.length > 5 ? ` and ${dangling.length - 5} more` : '';
  return `Deleted. Still pointing at it: ${shown}${more} — update those fields.`;
}

/** TEG-3 — mint a fresh bearer token for an external member; the old one
 *  stops working immediately. Kept in memory only. */
async function rotateToken(
  client: DaemonClient,
  id: string,
): Promise<{ ok: true; token: string } | { ok: false; status: number; error?: string }> {
  const epoch = captureClusterEpoch();
  const res = await client.teamRotateToken(id);
  if (!res.ok) {
    log.warn('teamStore.rotateToken failed', { id, status: res.status });
    return { ok: false, status: res.status, error: res.body };
  }
  if (isCurrentEpoch(epoch)) setState('tokens', id, res.data.token);
  return { ok: true, token: res.data.token };
}

// ── WS ──────────────────────────────────────────────────────────────

/** TEG-3 — external request lifecycle { member, request_id, ts }: flash a
 *  short-lived activity pulse on the member's card. */
function onTeamEvent(ev: DaemonEvent): void {
  const member = typeof ev.member === 'string' ? ev.member : null;
  if (!member) return;
  const stamp = Date.now();
  setState('requestPulse', member, stamp);
  setTimeout(() => {
    if (state.requestPulse[member] === stamp) {
      setState('requestPulse', member, undefined as unknown as number);
    }
  }, 4000);
}

export const teamStore = {
  state,
  bindCluster,
  hydrate,
  detail,
  get,
  create,
  duplicate,
  update,
  remove,
  rotateToken,
  onTeamEvent,
};

log.debug('state/team loaded');
