/**
 * types/project.ts — the project store (standard v43 §46) as the daemon
 * serves it: `GET /project[/<view>]` and `POST /project {argv, stdin?}`,
 * a pass-through to the project's own `meshkore.py` tool.
 *
 * Every record table carries `id` (display), `rev` (bumped on each write;
 * sent back as `--if-rev` so a concurrent edit answers 409) and `updated`.
 * `query` rows carry the table's own columns, `extra` (fields the schema
 * does not name) and `chars` (body length); `show` adds `uid`, `created`
 * and `body`. Columns the tool stores as JSON arrive decoded.
 */

/** The six statuses a task or an initiative can hold. */
export type ProjectStatus = 'backlog' | 'next' | 'active' | 'blocked' | 'done' | 'cancelled';

export const PROJECT_STATUSES: readonly ProjectStatus[] = [
  'backlog', 'next', 'active', 'blocked', 'done', 'cancelled',
];

/** Table names, as `query`/`new` take them. */
export type ProjectKind = 'tasks' | 'initiatives' | 'modules' | 'members' | 'docs' | 'records' | 'assets' | 'config';

interface RowBase {
  id: string;
  rev: number;
  updated: string | null;
  /** Fields the schema does not name (`completed_at`, `next`, …). */
  extra: Record<string, unknown>;
  /** Body length in characters. */
  chars: number;
}

export interface TaskRow extends RowBase {
  title: string | null;
  status: ProjectStatus;
  priority: string | null;
  module: string | null;
  initiative: string | null;
  owner: string | null;
  depends_on: string[];
  blocks: string[];
  tags: string[];
}

export interface InitiativeRow extends RowBase {
  title: string | null;
  status: ProjectStatus;
  priority: string | null;
  oneliner: string | null;
  owner: string | null;
  modules: string[];
  related: string[];
  target: string | null;
}

export interface ModuleRow extends RowBase {
  kind: string | null;
  parent: string | null;
  path: string | null;
  title: string | null;
}

export interface MemberRow extends RowBase {
  title: string | null;
  client: string | null;
  provider: string | null;
  model: string | null;
  effort: string | null;
  exposure: string | null;
  /** Knowledge-tree node ids pinned into this member's briefing. */
  context: string[];
}

/** Load policy of a knowledge-tree node. */
export type DocLoad = 'pinned' | 'skeleton' | 'on-demand';

export interface DocRow extends RowBase {
  /** `context`, `doc`, `workflow`, `decision`, `node`, … */
  kind: string | null;
  /** Knowledge-tree node id; null for documents outside the tree. */
  node: string | null;
  /** Parent node id in the knowledge tree. */
  parent: string | null;
  title: string | null;
  descr: string | null;
  load: DocLoad | null;
}

/** A non-markdown file kept as a record (YAML, mermaid sources, …). */
export interface RecordRow extends RowBase {
  kind: string | null;
  sha256: string | null;
}

export interface ProjectRows {
  tasks: TaskRow;
  initiatives: InitiativeRow;
  modules: ModuleRow;
  members: MemberRow;
  docs: DocRow;
  records: RecordRow;
}

export interface QueryResult<T> {
  table: string;
  filters: Record<string, string>;
  total: number;
  results: T[];
}

/** `show <ref>` — one whole record. The table's columns ride on top. */
export interface ShownRecord {
  uid: string;
  id: string;
  rev: number;
  created: string | null;
  updated: string | null;
  extra: Record<string, unknown>;
  body: string;
  table: string;
  chars: number;
  [field: string]: unknown;
}

/** `GET /project` — the base layer every agent starts from. */
export interface BaseLayer {
  text: string;
  chars: number;
  approx_tokens: number;
  pinned: string[];
}

export type AgentLiveStatus = 'idle' | 'working' | 'blocked' | 'offline' | 'unknown';

/** `agents` — a member with its live state (machine-local runtime). */
export interface AgentStateRow {
  id: string;
  rev: number;
  title: string | null;
  client: string | null;
  provider: string | null;
  model: string | null;
  effort: string | null;
  exposure: string | null;
  context: string[];
  status: AgentLiveStatus;
  task: string | null;
  initiative: string | null;
  session: string | null;
  runtime: string | null;
  note: string | null;
  updated_at: string | null;
}

export interface AgentsResult {
  agents: AgentStateRow[];
}

export interface SearchHit {
  /** Table the hit lives in (`tasks`, `docs`, … or `diary`). */
  tbl: string;
  id: string;
  title: string | null;
  status: string | null;
  kind: string | null;
  snippet: string;
  score: number;
}

export interface SearchResult {
  query: string;
  matched: number;
  shown: number;
  cut: 'relevance' | 'none';
  results: SearchHit[];
}

export interface HistoryEntry {
  seq: number;
  at: string;
  actor: string | null;
  tbl: string;
  uid: string;
  id: string | null;
  op: string;
  changes: Record<string, unknown>;
}

export interface HistoryResult {
  total: number;
  last_seq: number;
  results: HistoryEntry[];
}

/** Why a project call failed, in the terms the UI acts on. */
export type ProjectFailure =
  /** 409 `--if-rev`: someone wrote the record since it was read — reload. */
  | 'conflict'
  /** 409 not_migrated / unpinned_tool: the project needs operator action (`fix`). */
  | 'setup'
  /** 422: the tool refused the change (bad status, duplicate id, …). */
  | 'rule'
  /** 400: malformed arguments. */
  | 'bad_args'
  /** 404: unknown record or view. */
  | 'not_found'
  /** 403: command not available over HTTP. */
  | 'forbidden'
  /** No response at all. */
  | 'network'
  /** Anything else (401, 5xx). */
  | 'server';

export type ProjectResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; failure: ProjectFailure; error: string; fix?: string };

/** A field value as the tool takes it: scalars verbatim, lists as JSON. */
export type ProjectFieldValue = string | number | boolean | null | undefined | readonly string[];
export type ProjectFields = Record<string, ProjectFieldValue>;

/** `diary` — one day on record. */
export interface DiaryDay {
  day: string;
  updated: string | null;
  chars: number;
}

export interface DiaryList {
  total: number;
  results: DiaryDay[];
}

/** `diary <day>` — that day's text. */
export interface DiaryDayText {
  day: string;
  updated: string | null;
  text: string;
}

/** `delete <ref>` — `dangling` lists `<table> <id>.<column>` still pointing at it. */
export interface DeleteResult {
  ok: boolean;
  deleted: string;
  dangling: string[];
}
