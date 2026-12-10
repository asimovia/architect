/**
 * ModelSection — "Client, model & effort" (MemberDetailPanel section 1).
 *
 * Load-bearing UI: the daemon dispatches this member through the CLI,
 * provider, model and effort saved here (multi-CLI ClientDrivers +
 * MPV1), so the four fields are saved together in one write — a partial
 * save could leave a ZAI model id under the Anthropic provider.
 */

import { ClientModelEffortPicker, engineBody, type EngineChoice } from '~/components/team/ClientModelEffortPicker';
import { SectionSaveButton } from '~/components/ui/SectionSaveButton';
import type { ProjectFields } from '~/lib/daemon-client';
import { t } from '~/lib/i18n';

export function ModelSection(props: {
  value: EngineChoice;
  onChange: (next: EngineChoice) => void;
  saving: boolean;
  /** ATM16 — the draft differs from the saved card: the save hasn't left
   *  the browser yet, so open headers still (correctly) show the old engine. */
  dirty?: boolean;
  onSave: (fields: ProjectFields) => void;
}) {
  return (
    <section class="space-y-3">
      <div class="flex items-center justify-between">
        <h3 class="font-mono text-[10px] uppercase tracking-[0.14em] text-gray-500">
          {t('Client, model & effort')}
          {props.dirty && (
            <span class="ml-2 normal-case tracking-normal text-amber-300" title={t('Unsaved changes — press Save to store them on the member')}>
              ● {t('unsaved')}
            </span>
          )}
        </h3>
        <SectionSaveButton
          saving={props.saving}
          label={props.dirty ? t('Save ●') : t('Save')}
          onClick={() => props.onSave({ ...engineBody(props.value) })}
        />
      </div>
      <ClientModelEffortPicker value={props.value} onChange={props.onChange} />
    </section>
  );
}

export default ModelSection;
