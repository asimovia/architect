/**
 * StartKindPicker — first wizard step. Operator chooses revive / existing
 * folder / brand-new project. The "revive" choice is suppressed when no
 * stopped projects are on record.
 */
import { Show } from 'solid-js';
import WizardStep, { ChoiceButton } from './WizardStep';
import { t } from '~/lib/i18n';

export default function StartKindPicker(props: {
  stoppedCount: number;
  onRevive: () => void;
  onExisting: () => void;
  onNew: () => void;
}) {
  return (
    <WizardStep title={t('What do you want to do?')}>
      <Show when={props.stoppedCount > 0}>
        <ChoiceButton
          title={t('Connect a project I had before')}
          sub={t('{n} on record · daemon offline', { n: props.stoppedCount })}
          onClick={props.onRevive}
        />
      </Show>
      <ChoiceButton
        title={t('Add an existing folder')}
        sub={
          <>{t('I already have a folder with code on disk — no')} <code class="font-mono text-emerald-300">.meshkore/</code> {t('yet')}</>
        }
        onClick={props.onExisting}
      />
      <ChoiceButton
        title={t('Start a brand-new project')}
        sub={t('Empty — we create the folder + scaffold everything')}
        onClick={props.onNew}
      />
    </WizardStep>
  );
}
