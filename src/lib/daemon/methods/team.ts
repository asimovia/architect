/**
 * methods/team.ts — the team routes that are live runtime, not project
 * data: the LLM member drafter and TEG-3 external-access tokens. Member
 * records themselves are read and written through the project API.
 */

import { ChatMethods } from './chat';
import type { Result } from '../result';
import type { TeamDraftBody, TeamDraftResponse } from '../types/team';

export class TeamMethods extends ChatMethods {
  /** POST /team/draft — LLM normaliser: free-text mission → structured
   *  draft the operator reviews before saving (ATM4/ATM5). */
  async teamDraft(body: TeamDraftBody, signal?: AbortSignal): Promise<Result<TeamDraftResponse>> {
    return this.request<TeamDraftResponse>('POST', '/team/draft', body, signal);
  }

  /** TEG-3 — POST /team/<id>/token/rotate. Mints a fresh bearer token
   *  for an external member; the old one stops working immediately. */
  async teamRotateToken(id: string, signal?: AbortSignal): Promise<Result<{ token: string }>> {
    return this.request<{ token: string }>(
      'POST', `/team/${encodeURIComponent(id)}/token/rotate`, {}, signal,
    );
  }
}
