/**
 * types/roadmap.ts — roadmap orchestration: the live-task overlay.
 */

/** py-1.28.3 — live-task overlay row from GET /roadmap/live. */
export interface LiveTaskEntry {
  conv: string;
  task_id: string;
  initiative_id: string | null;
  agent_id: string | null;
}
export interface LiveTasksResponse {
  tasks: LiveTaskEntry[];
  ts: string;
}
