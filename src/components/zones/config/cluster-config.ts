/**
 * cluster-config.ts — the cluster configuration is the project config
 * key `cluster` (JSON text). Read with `config get cluster`, written with
 * `config set cluster` and the new text on stdin.
 */

import type { DaemonClient } from '~/lib/daemon-client';
import { projectStore } from '~/state/project';

export const ARCHITECT_TOKEN = '.meshkore/credentials/architect-token';

/** The project-config key the cluster configuration lives under. */
export const CLUSTER_CONFIG_KEY = 'cluster';

/** Pretty JSON, or an error sentence when the text is not a JSON object. */
export function normalizeClusterJson(text: string): { ok: true; text: string } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The cluster config must be a JSON object.' };
  }
  return { ok: true, text: JSON.stringify(parsed, null, 1) + '\n' };
}

/** Write the cluster config and re-read the project. Returns an error
 *  sentence, or null on success. */
export async function saveClusterConfig(client: DaemonClient, key: string, text: string): Promise<string | null> {
  const norm = normalizeClusterJson(text);
  if (!norm.ok) return norm.error;
  const res = await client.projectConfigSet(CLUSTER_CONFIG_KEY, norm.text);
  if (!res.ok) return res.error;
  await projectStore.refreshNow(client, key);
  return null;
}
