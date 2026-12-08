/**
 * project-wire.ts — how the cockpit speaks to the project tool, and how
 * it reads the answer. Pure and dependency-free so `npm test` covers it.
 *
 * Arguments: the tool parses `field=value` (split on the first `=`), takes
 * JSON for list columns, and argparse reads anything starting with `-` as
 * an option — so text values always travel as `--opt=value`, never as a
 * separate word.
 */

import type { ProjectFailure, ProjectFieldValue, ProjectFields } from './types/project.ts';

/** One `field=value` word. Lists go as JSON; null/undefined clear the field. */
export function fieldArg(key: string, value: ProjectFieldValue): string {
  if (key.includes('=') || key.startsWith('-') || !key) {
    throw new Error(`invalid field name ${JSON.stringify(key)}`);
  }
  if (value === null || value === undefined) return `${key}=`;
  if (Array.isArray(value)) return `${key}=${JSON.stringify(value)}`;
  return `${key}=${String(value)}`;
}

export function fieldArgs(fields: ProjectFields): string[] {
  return Object.entries(fields).map(([k, v]) => fieldArg(k, v));
}

/** `--if-rev=<rev>` when the caller read a revision; nothing otherwise. */
export function ifRevArg(rev: number | null | undefined): string[] {
  return typeof rev === 'number' && Number.isFinite(rev) ? [`--if-rev=${rev}`] : [];
}

export function newArgv(kind: string, fields: ProjectFields): string[] {
  return ['new', kind, ...fieldArgs(fields)];
}

export function setArgv(ref: string, fields: ProjectFields, rev: number | null | undefined): string[] {
  const words = fieldArgs(fields);
  if (words.length === 0) throw new Error('set needs at least one field');
  return ['set', ref, ...words, ...ifRevArg(rev)];
}

/** Query-string for `GET /project/<view>`: empty values are left out. */
export function viewQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '' || v === false) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v === true ? '1' : String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export interface DecodedFailure {
  failure: ProjectFailure;
  error: string;
  fix?: string;
}

/**
 * Read a non-2xx answer. The daemon maps the tool's refusals onto status
 * codes; the body is `{error, fix?}`. 409 is two different things: a
 * revision conflict (re-read and retry) or a project the tool cannot open
 * (`not_migrated` / `unpinned_tool`, which carries the `fix` to show).
 */
export function decodeFailure(status: number, rawBody: string, netError?: string): DecodedFailure {
  if (status === 0) {
    return { failure: 'network', error: netError || 'The daemon did not answer.' };
  }
  let error = '';
  let fix: string | undefined;
  try {
    const parsed = JSON.parse(rawBody) as { error?: unknown; fix?: unknown };
    if (parsed && typeof parsed.error === 'string') error = parsed.error.trim();
    if (parsed && typeof parsed.fix === 'string' && parsed.fix.trim()) fix = parsed.fix.trim();
  } catch {
    error = rawBody.trim().slice(0, 240);
  }
  const say = (fallback: string): string =>
    error ? error.charAt(0).toUpperCase() + error.slice(1) : fallback;
  if (status === 409 && fix) {
    const what = error === 'not_migrated'
      ? 'This project has not been moved to the project store yet.'
      : error === 'unpinned_tool'
        ? 'This project carries a build of the project tool this daemon does not trust.'
        : say('The project tool cannot open this project.');
    return { failure: 'setup', error: what, fix };
  }
  if (status === 409) {
    return { failure: 'conflict', error: say('Changed elsewhere since it was read.') };
  }
  if (status === 422) return { failure: 'rule', error: say('The project refused the change.') };
  if (status === 400) return { failure: 'bad_args', error: say('Malformed request.') };
  if (status === 404) return { failure: 'not_found', error: say('Not found.') };
  if (status === 403) return { failure: 'forbidden', error: say('Not available over HTTP.') };
  if (status === 401) return { failure: 'server', error: 'Unauthorized — the cockpit token was rejected.' };
  return { failure: 'server', error: say(`The daemon failed (HTTP ${status}).`) };
}
