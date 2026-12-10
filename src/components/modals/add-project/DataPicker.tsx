/**
 * DataPicker — local-only vs cloud-sync. Cloud sets storage.mode=remote
 * in the generated cluster.yaml and adds a cluster.meshkore.com note.
 */
import WizardStep, { ChoiceButton } from './WizardStep';
import { t } from '~/lib/i18n';

export default function DataPicker(props: { onPick: (d: 'local' | 'cloud') => void }) {
  return (
    <WizardStep
      title={t('Where should project data live?')}
      subtitle={t('Cloud sync lets you see the project from any device. Local-only means everything stays on this machine.')}
    >
      <ChoiceButton
        title={t('Local only')}
        sub={t('Stays on this machine · architect talks to the daemon on localhost · free forever')}
        onClick={() => props.onPick('local')}
      />
      <ChoiceButton
        title={t('Cloud sync')}
        sub={t('Sync via cluster.meshkore.com so you can see this project from any device · free in v1, may become a paid service later')}
        onClick={() => props.onPick('cloud')}
      />
    </WizardStep>
  );
}
