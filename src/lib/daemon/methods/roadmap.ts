/**
 * methods/roadmap.ts — roadmap ORCHESTRATION: what is running now, the
 * execution queue, and starting a run. The plan itself (initiatives,
 * tasks) is project data and lives behind `methods/project.ts`.
 */

import { ProjectMethods } from './project';
import type { Result } from '../result';
import type { LiveTasksResponse } from '../types/roadmap';

export class RoadmapMethods extends ProjectMethods {
  /** Which task each live subagent works on RIGHT NOW. Polled (~2.5s) so
   *  the roadmap loader is reliable even if a conv.* WS event was missed
   *  (reconnect / project switch). */
  async liveTasks(signal?: AbortSignal): Promise<Result<LiveTasksResponse>> {
    return this.request<LiveTasksResponse>('GET', '/roadmap/live', undefined, signal);
  }

  /** ORC2 — the execution queue as SERVER state: the ordered initiative
   *  ids the operator staged. The daemon prunes anything already
   *  finished, so what comes back is what would actually run. */
  async roadmapQueueGet(signal?: AbortSignal): Promise<Result<{ initiatives: string[]; count: number }>> {
    return this.request<{ initiatives: string[]; count: number }>(
      'GET', '/roadmap/queue', undefined, signal, /*requireAuth*/ false,
    );
  }

  /** ORC2 — replace the queue. The daemon broadcasts `roadmap.queue_updated`
   *  so every other tab (and the Architect's next briefing) sees the same
   *  list. */
  async roadmapQueueSet(
    initiatives: string[],
    signal?: AbortSignal,
  ): Promise<Result<{ initiatives: string[]; count: number }>> {
    return this.request<{ initiatives: string[]; count: number }>(
      'POST', '/roadmap/queue', { initiatives }, signal,
    );
  }

  /** BT-19 — run the given initiatives, in order, on the Architect. The
   *  daemon owns the kickoff text and the queue; `202 {conv, initiatives,
   *  started, queued}` names the conv that runs it. */
  async roadmapRun(
    initiatives: string[],
    signal?: AbortSignal,
  ): Promise<Result<{ conv: string; initiatives: string[]; started: boolean; queued: boolean }>> {
    return this.request<{ conv: string; initiatives: string[]; started: boolean; queued: boolean }>(
      'POST', '/roadmap/run', { initiatives }, signal,
    );
  }
}
