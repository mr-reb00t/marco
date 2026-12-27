// Conexiones: every service Marco can connect, with what it gives, how it is now and one button to connect it, fix it or
// open its settings. The services are in ../connections.tsx.
import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import { caps, has } from '../caps';
import { Icon } from '../components/icons';
import { Button, Modal, PageHeader } from '../components/ui';
import { CONN_GROUPS, offeredConnections, type ConnCtx, type Connection, type ConnState } from '../connections';
import { t } from '../i18n';
import type { SectionProps } from './common';

/** 'loading' until the server answers; 'unknown' when its state could not be read. */
type Shown = ConnState | { kind: 'loading' } | { kind: 'unknown' };

const PILL: Record<Shown['kind'], string> = { ok: 'Conectado', attention: 'Revisar', off: 'Sin conectar', loading: 'Comprobando…', unknown: 'No se pudo comprobar' };
const ACTION: Record<Shown['kind'], string> = { ok: 'Ajustes', attention: 'Arreglar', off: 'Conectar', loading: 'Ajustes', unknown: 'Ajustes' };

export function ConnectionsSection({ me, saved, go }: SectionProps) {
  const [states, setStates] = useState<Record<string, Shown>>({});
  const [open, setOpen] = useState<Connection | null>(null);
  const [round, setRound] = useState(0);
  const list = offeredConnections(caps(), me);

  useEffect(() => {
    let live = true;
    const none = () => null;
    const shared = Promise.all([api.dashboard().catch(none), has('status') ? api.status().catch(none) : null]);
    for (const c of list) {
      Promise.all([shared, c.load?.()])
        .then(([[dash, status], data]): Shown => {
          const ctx: ConnCtx = { cfg: saved, me, sources: dash?.sources ?? status?.sources ?? null, warnings: dash?.warnings ?? [], status };
          return c.state(ctx, data);
        })
        .catch((): Shown => ({ kind: 'unknown' }))
        .then((s) => live && setStates((x) => ({ ...x, [c.id]: s })));
    }
    return () => {
      live = false;
    };
  }, [saved.revision, round]);

  const card = (c: Connection) => {
    const s = states[c.id] ?? { kind: 'loading' as const };
    const name = t(c.name);
    return (
      <li key={c.id} class={`conn conn--${s.kind}`} id={`conn-${c.id}`}>
        <div class="conn__head">
          <span class="conn__icon">
            <Icon name={c.icon} size={20} />
          </span>
          <h3>{name}</h3>
          <span class={`conn__pill conn__pill--${s.kind}`}>
            {s.kind === 'ok' && <Icon name="check" size={12} />}
            {s.kind === 'attention' && <Icon name="alert" size={12} />}
            {t(PILL[s.kind])}
          </span>
        </div>
        <div class="conn__body">
          <div class="conn__text">
            <p>{t(c.desc)}</p>
            {s.kind === 'attention' && <p class="conn__reason">{s.reason}</p>}
            {s.kind === 'ok' && s.detail && (
              <p class="conn__detail" title={s.detail}>
                {s.detail}
              </p>
            )}
          </div>
          <Button size="sm" variant={s.kind === 'attention' ? 'primary' : s.kind === 'off' ? 'default' : 'ghost'} aria-label={`${t(ACTION[s.kind])}: ${name}`} onClick={() => (c.dialog ? setOpen(c) : go(c.route))}>
            {t(ACTION[s.kind])}
          </Button>
        </div>
      </li>
    );
  };
  const wrong = list.filter((c) => states[c.id]?.kind === 'attention');
  const groups = CONN_GROUPS.map((g) => ({ ...g, items: list.filter((c) => c.group === g.id && !wrong.includes(c)) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title={t('Conexiones')} desc={t('Los servicios que Marco puede usar, qué da cada uno y cómo está ahora.')} />
      {wrong.length > 0 && (
        <section class="conn-group" aria-labelledby="conn-g-wrong">
          <h2 id="conn-g-wrong">{t('Necesitan atención')}</h2>
          <ul class="conn-grid">{wrong.map(card)}</ul>
        </section>
      )}
      {groups.map((g) => (
        <section class="conn-group" key={g.id} aria-labelledby={`conn-g-${g.id}`}>
          <h2 id={`conn-g-${g.id}`}>{t(g.label)}</h2>
          <ul class="conn-grid">{g.items.map(card)}</ul>
        </section>
      ))}
      {open && (
        <Modal
          title={t(open.name)}
          icon={open.icon}
          onClose={() => {
            setOpen(null);
            setRound((n) => n + 1);
          }}
        >
          {open.dialog!()}
        </Modal>
      )}
    </>
  );
}
