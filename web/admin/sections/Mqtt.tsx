// "MQTT" (server/mqtt.js), a card of API y webhooks: the broker, what Marco says there and whether it takes orders.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { MqttConfig, MqttStatus } from '../../shared/types';
import { MQTT_DEFAULTS } from '../../../server/core/mqttCore.js';
import { api, ApiError } from '../api';
import { toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Field, NOT_A_LOGIN, NumberInput, Segmented, StatusDot, TextInput, ToggleRow } from '../components/ui';
import { relTime, t } from '../i18n';
import { mqttErrorText } from '../mqttText';
import type { SectionProps } from './common';

const targetOf = (m: MqttConfig) => `${m.tls}|${m.host.trim()}|${m.port}|${m.user.trim()}`;

export function MqttCard({ cfg, set, errors, saved }: SectionProps) {
  const m: MqttConfig = { ...MQTT_DEFAULTS, ...cfg.mqtt };
  const live: MqttConfig = { ...MQTT_DEFAULTS, ...saved.mqtt };
  const [status, setStatus] = useState<MqttStatus | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<{ loading: boolean; res?: { ok: boolean; error?: string } }>({ loading: false });
  const timer = useRef<number | undefined>(undefined);
  const upd = (p: Partial<MqttConfig>) => {
    set((d) => void (d.mqtt = { ...MQTT_DEFAULTS, ...d.mqtt, ...p }));
    setTest({ loading: false });
  };
  const load = () => api.mqtt().then(setStatus, () => undefined);
  const liveSig = JSON.stringify(live);
  useEffect(() => {
    load();
    // the connection comes and goes by itself: look while the card is there
    timer.current = window.setInterval(() => document.visibilityState === 'visible' && live.enabled && load(), 4000);
    return () => clearInterval(timer.current);
  }, [liveSig]);

  // the stored password is for the saved broker and user, unless it says otherwise
  const kept = !!status?.password.set && !status.password.otherUrl && targetOf(m) === targetOf(live);
  const run = async () => {
    setTest({ loading: true });
    try {
      setTest({ loading: false, res: await api.testMqtt({ ...m, ...(password ? { password } : {}) }) });
    } catch (e) {
      setTest({ loading: false, res: { ok: false, error: (e as ApiError).status === 429 ? 'timeout' : 'invalid' } });
    }
  };
  const savePassword = async (value: string) => {
    setBusy(true);
    try {
      setStatus(await api.setMqttPassword({ password: value, host: m.host, port: m.port, tls: m.tls, user: m.user }));
      setPassword('');
      toast(value ? t('Contraseña guardada') : t('Contraseña quitada'));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const state = !live.enabled ? null : status?.state;
  const slug = status?.targets[0]?.slug ?? 'salon';
  return (
    <Card
      id="api-mqtt"
      scope="global"
      title="MQTT"
      icon="wifi"
      desc={t('Marco publica cómo están tus pantallas en tu broker MQTT y recibe órdenes de él. Para Home Assistant, Node-RED y parecidos.')}
    >
      <ToggleRow label={t('Activar MQTT')} checked={m.enabled} onChange={(enabled) => upd({ enabled })} />
      {state && (
        <div class={`mqtt-state ${state === 'connected' ? 'is-ok' : status?.error ? 'is-err' : ''}`} role="status">
          <StatusDot state={state === 'connected' ? (status?.error ? 'warn' : 'ok') : status?.error ? 'error' : 'idle'} />
          <span>
            <strong>{state === 'connected' ? t('Conectado') : state === 'connecting' ? t('Conectando…') : t('Sin conexión')}</strong>
            {state === 'connected' && status?.since && <span class="muted"> · {live.host} · {relTime(status.since)}</span>}
            {status?.error && <span class="mqtt-state__why">{mqttErrorText(status.error)}{state === 'offline' && ` ${t('Marco lo vuelve a intentar solo.')}`}</span>}
            {status?.password.otherUrl && <span class="mqtt-state__why">{t('La contraseña guardada es de otro broker o usuario. Escríbela otra vez.')}</span>}
            {status?.lastMessage && (
              <span class="muted small mqtt-state__why">
                {status.lastMessage.ok ? t('Última orden: {topic}', { topic: status.lastMessage.topic }) : `${t('Orden rechazada')}: ${status.lastMessage.topic} (${status.lastMessage.reason})`} · {relTime(status.lastMessage.at)}
              </span>
            )}
          </span>
        </div>
      )}
      <div class={`stack ${m.enabled ? '' : 'is-disabled'}`}>
        <div class="mqtt-host">
          <Field label={t('Dirección del broker')} error={errors['mqtt.host']}>
            <TextInput mono value={m.host} error={!!errors['mqtt.host']} placeholder="homeassistant.local" onValue={(host) => upd({ host: host.replace(/^\w+:\/\//, '') })} />
          </Field>
          <Field label={t('Puerto')}>
            <NumberInput value={m.port} min={1} max={65535} error={!(m.port >= 1 && m.port <= 65535)} onValue={(port) => upd({ port })} />
          </Field>
        </div>
        <ToggleRow label={t('Conexión cifrada (TLS)')} checked={m.tls} onChange={(tls) => upd({ tls, ...(m.port === (tls ? 1883 : 8883) ? { port: tls ? 8883 : 1883 } : {}) })} />
        {m.tls && <ToggleRow label={t('Certificado autofirmado')} hint={t('Acepta certificados HTTPS autofirmados (solo en tu red local)')} checked={m.insecureTls} onChange={(insecureTls) => upd({ insecureTls })} />}
        <div class="grid grid--2">
          <Field label={t('Usuario')}>
            <TextInput value={m.user} autocomplete="off" {...NOT_A_LOGIN} onValue={(user) => upd({ user })} />
          </Field>
          <Field label={t('Contraseña')} hint={t('Se guarda solo en el servidor y nunca se vuelve a mostrar.')}>
            {kept && !password ? (
              <div class="search-row">
                <span class="wx-key-saved">
                  <Icon name="check" size={14} /> {t('Contraseña guardada')}
                </span>
                <Button variant="danger" loading={busy} onClick={() => void savePassword('')}>
                  {t('Quitar')}
                </Button>
              </div>
            ) : (
              <form class="search-row" onSubmit={(e) => { e.preventDefault(); if (password) void savePassword(password); }}>
                <TextInput type="password" value={password} autocomplete="new-password" {...NOT_A_LOGIN} onValue={(v) => { setPassword(v); setTest({ loading: false }); }} />
                <Button type="submit" disabled={!password || !m.host.trim()} loading={busy}>
                  {t('Guardar')}
                </Button>
              </form>
            )}
          </Field>
        </div>
        <div class="row-actions">
          <Button icon="play" loading={test.loading} disabled={!m.host.trim()} onClick={() => void run()}>
            {t('Probar')}
          </Button>
          {test.res && (
            <span class={test.res.ok ? 'ok-text' : 'err-text'} role="status">
              <Icon name={test.res.ok ? 'check' : 'alert'} size={15} /> {test.res.ok ? t('El broker acepta la conexión.') : mqttErrorText(test.res.error ?? 'unreachable')}
            </span>
          )}
        </div>
        <ToggleRow label={t('Recibir órdenes')} hint={t('Modo noche, modo privado, recargar, identificar, ir a otra pantalla, avisos y valores. Puede darlas cualquiera que escriba en tu broker.')} checked={m.commands} onChange={(commands) => upd({ commands })} />
        <ToggleRow label={t('Publicar el próximo evento')} hint={t('Su título, hora y lugar quedan a la vista de todo lo que lea el broker. El modo privado se respeta.')} checked={m.nextEvent} onChange={(nextEvent) => upd({ nextEvent })} />
        <ToggleRow label={t('Aparecer solo en Home Assistant')} hint={t('Cada pantalla aparece como un dispositivo con sus sensores y botones (MQTT discovery).')} checked={m.discovery} onChange={(discovery) => upd({ discovery })} />
        <details class="mqtt-more">
          <summary>{t('Opciones avanzadas')}</summary>
          <div class="stack">
            <div class="grid grid--2">
              <Field label={t('Tema base')} error={errors['mqtt.base']}>
                <TextInput mono value={m.base} error={!!errors['mqtt.base']} onValue={(base) => upd({ base: base.trim() })} />
              </Field>
              {m.discovery && (
                <Field label={t('Prefijo de discovery')} error={errors['mqtt.discoveryPrefix']}>
                  <TextInput mono value={m.discoveryPrefix} error={!!errors['mqtt.discoveryPrefix']} onValue={(v) => upd({ discoveryPrefix: v.trim() })} />
                </Field>
              )}
              <Field label={t('Versión de MQTT')}>
                <Segmented full value={m.version} options={[{ value: 4 as const, label: '3.1.1' }, { value: 5 as const, label: '5' }]} onChange={(version) => upd({ version })} />
              </Field>
            </div>
          </div>
        </details>
        <details class="mqtt-more">
          <summary>{t('Temas que usa Marco')}</summary>
          <ul class="mqtt-topics">
            <li><code>{m.base}/status</code> <span class="muted small">online, offline</span></li>
            <li><code>{m.base}/{slug}/state</code> <span class="muted small">{t('el estado de la pantalla, en JSON')}</span></li>
            {m.nextEvent && <li><code>{m.base}/{slug}/next_event</code></li>}
            {m.commands && (
              <>
                <li><code>{m.base}/{slug}/night/set</code> <span class="muted small">on, off, auto</span></li>
                <li><code>{m.base}/{slug}/privacy/set</code> <span class="muted small">on, off, toggle</span></li>
                <li><code>{m.base}/{slug}/reload/set</code>, <code>…/identify/set</code></li>
                <li><code>{m.base}/{slug}/show/set</code> <span class="muted small">{(status?.targets ?? []).filter((x) => x.kind === 'screen').map((x) => x.slug).slice(0, 4).join(', ')}, home</span></li>
                <li><code>{m.base}/{slug}/announce/set</code> <span class="muted small">{t('un texto, o el JSON de /api/hooks/announce')}</span></li>
                <li><code>{m.base}/value/solar.today/set</code> <span class="muted small">12.6</span></li>
              </>
            )}
          </ul>
          {m.commands && <p class="muted small">{t('Sin el nombre de la pantalla ({topic}), la orden es para todas.', { topic: `${m.base}/night/set` })}</p>}
        </details>
      </div>
      {m.enabled && !m.user && !m.tls && <Callout>{t('Protege tu broker con usuario y contraseña: quien pueda escribir en él puede mandar avisos a tus pantallas.')}</Callout>}
    </Card>
  );
}
