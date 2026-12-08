/**
 * methods/project.ts — the project store (standard v43 §46). The ONE place
 * the cockpit reads and writes project data: tasks, initiatives, modules,
 * team members, docs, records, the diary and the config.
 *
 *   GET  /project                → base layer
 *   GET  /project/<view>?...     → base | show | search | query | ready |
 *                                  agents | history | hint
 *   POST /project {argv, stdin?} → any tool command
 *
 * Every write that edits an existing record sends `--if-rev` with the rev
 * the view read; a 409 `conflict` means another writer got there first and
 * the caller reloads. Failures come back as `ProjectResult` with a
 * `failure` the UI branches on (see `project-wire.decodeFailure`).
 */

import { ConfigMethods } from './config';
import { decodeFailure, ifRevArg, newArgv, setArgv, viewQuery } from '../project-wire';
import type { Result } from '../result';
import type {
  AgentsResult,
  BaseLayer,
  DeleteResult,
  DiaryDayText,
  DiaryList,
  HistoryResult,
  ProjectFields,
  ProjectKind,
  ProjectResult,
  ProjectRows,
  QueryResult,
  SearchResult,
  ShownRecord,
} from '../types/project';

function toProjectResult<T>(res: Result<T>): ProjectResult<T> {
  if (res.ok) return { ok: true, data: res.data };
  return { ok: false, status: res.status, ...decodeFailure(res.status, res.body, res.error) };
}

export class ProjectMethods extends ConfigMethods {
  private async projectView<T>(
    view: string,
    params: Record<string, string | number | boolean | null | undefined> = {},
    signal?: AbortSignal,
  ): Promise<ProjectResult<T>> {
    const path = `/project/${encodeURIComponent(view)}${viewQuery(params)}`;
    return toProjectResult(await this.request<T>('GET', path, undefined, signal));
  }

  /** Run one tool command. Prefer the typed writers below. */
  async projectRun<T = ShownRecord>(argv: string[], signal?: AbortSignal, stdin?: string): Promise<ProjectResult<T>> {
    const body = stdin === undefined ? { argv } : { argv, stdin };
    return toProjectResult(await this.request<T>('POST', '/project', body, signal));
  }

  // ── reads ─────────────────────────────────────────────────────────

  async projectBase(member?: string, signal?: AbortSignal): Promise<ProjectResult<BaseLayer>> {
    return this.projectView<BaseLayer>('base', { for: member }, signal);
  }

  async projectShow(
    ref: string,
    opts: { section?: string; outline?: boolean } = {},
    signal?: AbortSignal,
  ): Promise<ProjectResult<ShownRecord>> {
    return this.projectView<ShownRecord>('show', { ref, section: opts.section, outline: opts.outline }, signal);
  }

  async projectQuery<K extends keyof ProjectRows>(
    kind: K,
    filters: Record<string, string> = {},
    opts: { open?: boolean } = {},
    signal?: AbortSignal,
  ): Promise<ProjectResult<QueryResult<ProjectRows[K]>>> {
    return this.projectView<QueryResult<ProjectRows[K]>>('query', { kind, ...filters, open: opts.open }, signal);
  }

  async projectSearch(
    q: string,
    opts: { kind?: string; open?: boolean; all?: boolean } = {},
    signal?: AbortSignal,
  ): Promise<ProjectResult<SearchResult>> {
    return this.projectView<SearchResult>('search', { q, kind: opts.kind, open: opts.open, all: opts.all }, signal);
  }

  async projectAgents(signal?: AbortSignal): Promise<ProjectResult<AgentsResult>> {
    return this.projectView<AgentsResult>('agents', {}, signal);
  }

  async projectHistory(
    opts: { ref?: string; since?: number } = {},
    signal?: AbortSignal,
  ): Promise<ProjectResult<HistoryResult>> {
    return this.projectView<HistoryResult>('history', { ref: opts.ref, since: opts.since }, signal);
  }

  /** `config get <key>` → the stored text (cluster config is JSON text). */
  async projectConfigGet(key: string, signal?: AbortSignal): Promise<ProjectResult<string>> {
    const res = await this.projectRun<{ text: string }>(['config', 'get', key], signal);
    return res.ok ? { ok: true, data: res.data.text ?? '' } : res;
  }

  /** `diary [--since]` → the days on record, newest first, with sizes. */
  async projectDiary(since?: string, signal?: AbortSignal): Promise<ProjectResult<DiaryList>> {
    return this.projectRun<DiaryList>(since ? ['diary', `--since=${since}`] : ['diary'], signal);
  }

  /** `diary <day>` → that day's whole text. */
  async projectDiaryDay(day: string, signal?: AbortSignal): Promise<ProjectResult<DiaryDayText>> {
    return this.projectRun<DiaryDayText>(['diary', day], signal);
  }

  // ── writes ────────────────────────────────────────────────────────

  /** `config set <key>` with the new text on stdin. */
  async projectConfigSet(key: string, text: string, signal?: AbortSignal): Promise<ProjectResult<ShownRecord>> {
    return this.projectRun<ShownRecord>(['config', 'set', key], signal, text);
  }

  /** Remove the record read at `rev`; `dangling` lists what still points at it. */
  async projectRemove(ref: string, rev: number, signal?: AbortSignal): Promise<ProjectResult<DeleteResult>> {
    return this.projectRun<DeleteResult>(['delete', ref, ...ifRevArg(rev)], signal);
  }

  async projectNew(kind: ProjectKind, fields: ProjectFields, signal?: AbortSignal): Promise<ProjectResult<ShownRecord>> {
    return this.projectRun<ShownRecord>(newArgv(kind, fields), signal);
  }

  /** Change fields of the record read at `rev`. */
  async projectSet(
    ref: string,
    fields: ProjectFields,
    rev: number,
    signal?: AbortSignal,
  ): Promise<ProjectResult<ShownRecord>> {
    return this.projectRun<ShownRecord>(setArgv(ref, fields, rev), signal);
  }
}
