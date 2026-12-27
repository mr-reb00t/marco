// Avisos > Timbre y movimiento: the doorbell camera and the motion alerts (POST /api/hooks/doorbell), whatever rings:
// Home Assistant, one of Marco's own cameras or a script.
import { PageHeader } from '../components/ui';
import { has } from '../caps';
import { t } from '../i18n';
import { CodeBlock, hookBase } from './Api';
import type { SectionProps } from './common';
import { DoorbellCard } from './HomeAssistant';

/** Home Assistant takes a snapshot of the camera and sends it with the ring; the file is removed right after, since
 *  Home Assistant serves www/ at /local/ without a sign in. */
const snapshotYaml = (base: string) => `# ${t('configuration.yaml de Home Assistant')}
shell_command:
  marco_doorbell: >-
    curl -s -X POST -H "Authorization: Bearer cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    -F image=@/config/www/doorbell.jpg -F action=ring -F seconds=60
    ${base}/api/hooks/doorbell
  marco_doorbell_clean: rm -f /config/www/doorbell.jpg

automation:
  - alias: "${t('Timbre en las pantallas de Marco')}"
    triggers:
      - trigger: state
        entity_id: binary_sensor.front_door_doorbell
        to: "on"
    actions:
      - action: camera.snapshot
        target:
          entity_id: camera.front_door
        data:
          filename: /config/www/doorbell.jpg
      - action: shell_command.marco_doorbell
      - action: shell_command.marco_doorbell_clean
    mode: single`;

export function DoorbellSection(props: SectionProps) {
  // a server without a live camera (Marco Cloud) shows the picture sent with the ring
  const snapshot = !has('doorbellLive');
  return (
    <>
      <PageHeader title={t('Timbre y movimiento')} desc={t('Las pantallas muestran la cámara cuando llaman a la puerta o cuando se mueve algo.')} />
      <DoorbellCard {...props} snapshot={snapshot} example={snapshot ? <CodeBlock lang="yaml" code={snapshotYaml(hookBase())} /> : undefined} />
    </>
  );
}
