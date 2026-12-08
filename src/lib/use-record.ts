/**
 * use-record.ts — read one whole project record (`show <id>`: body,
 * `extra`, every column) for the ACTIVE project, with a shared cache.
 *
 * The resource SOURCE depends only on the record (id + rev), never on
 * `daemonStore.state.client`: on a project switch the active client flips
 * BEFORE the roadmap `<For>` re-renders with the new rows, and a source
 * that tracked the client would re-fire as (newClient, oldId). The client
 * is read inside the fetcher instead.
 *
 * Cache entries are stamped with the project they were read from (ids
 * collide across projects) and the `rev` they were read at — a newer rev
 * in the snapshot is a fresh key, so an edited record re-reads by itself.
 */

import { createResource } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import type { ShownRecord } from '~/lib/daemon-client';

interface Entry { project: string; rev: number; record: ShownRecord }

const cache = new Map<string, Entry>();

const currentProject = (): string => daemonStore.state.client?.transport.projectId ?? '';

function cached(ref: RecordRef | null): ShownRecord | null {
  if (!ref) return null;
  const hit = cache.get(ref.id);
  return hit && hit.project === currentProject() && hit.rev === ref.rev ? hit.record : null;
}

export interface RecordRef { id: string; rev: number }

export interface RecordReader {
  /** The record — the cached copy until the read lands, null on error. */
  record: () => ShownRecord | null;
  /** Shorthand for `record()?.body ?? ''`. */
  body: () => string;
  loading: () => boolean;
}

/** Read one record. `null` parks the read. */
export function useRecord(ref: () => RecordRef | null): RecordReader {
  const [res] = createResource<ShownRecord | null, RecordRef>(
    () => {
      const r = ref();
      return r ? { id: r.id, rev: r.rev } : null;
    },
    async (input) => {
      const hit = cached(input);
      if (hit) return hit;
      const client = daemonStore.state.client;
      if (!client) return null;
      const project = client.transport.projectId ?? '';
      const r = await client.projectShow(input.id);
      if (!r.ok) return null;
      cache.set(input.id, { project, rev: r.data.rev, record: r.data });
      return r.data;
    },
  );
  const record = (): ShownRecord | null => res() ?? cached(ref());
  return {
    record,
    body: () => record()?.body ?? '',
    loading: () => res.loading,
  };
}
