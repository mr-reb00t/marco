// "Historial de cambios" on Copias de seguridad: each save with who, when and what changed, and the way back to any of
// them. The server works the changes out one save at a time (server/history.js), so the list asks for them in order as
// it shows them. confirmRestore() is also what "Restaurar" of an automatic copy opens.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HistoryChanges, HistoryEntry, HistoryResponse, StoredConfig } from '../../shared/types';
import { actorLabel } from '../activityText';
import { api, ApiError } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Empty } from '../components/ui';
import { fmtDateTime, fmtDay, fmtTime, todayIn } from '../dates';
import { historyBlocks, historySummary, type HistoryBlock, type HistoryLine } from '../historyText';
import { t } from '../i18n';

const PAGE = 8;
/** An entry with more lines than this shows only what it touches, with the rest behind "Ver todo". */
const SHORT = 6;

/** The names of Personalizado's cards come with the editor's list of kinds, loaded only when a change names one. */
async function blocksOf(c: HistoryChanges): Promise<HistoryBlock[]> {
  const cards = c.changes.some((x) => x.items?.some((i) => 'kind' in i));
  const kindName = cards ? (await import('../builder/kinds')).kindName : (k: string) => k;
  return historyBlocks(c.changes, kindName);
}

const HEX = /^#[0-9a-f]{6}$/i;
const Value = ({ v }: { v: string }) => (
  <span class="hist__v">
    {HEX.test(v) && <span class="dot-color" style={{ background: v }} />}
    {v}
  </span>
);

function Line({ l }: { l: HistoryLine }) {
  return (
    <li class={`hist__line hist__line--${l.op}`}>
      <span class="hist__op" aria-label={l.op === 'add' ? t('Añadido') : l.op === 'del' ? t('Quitado') : t('Cambiado')}>
        {l.op === 'add' ? '+' : l.op === 'del' ? '−' : '•'}
      </span>
      <span>
        {l.text}
        {l.to !== undefined && (
          <>
            : <Value v={l.from ?? ''} /> <span aria-hidden="true">→</span> <Value v={l.to} />
          </>
        )}
      </span>
    </li>
  );
}

/** The changes by section. */
const Changes = ({ blocks }: { blocks: HistoryBlock[] }) => (
  <div class="hist__blocks">
    {blocks.map((b) => (
      <div class="hist__block">
        <strong>{b.screen === 'added' ? t('Pantalla nueva: {name}', { name: b.title }) : b.screen === 'removed' ? t('Pantalla quitada: {name}', { name: b.title }) : b.title}</strong>
        {(b.lines.length > 0 || b.more > 0) && (
          <ul>
            {b.lines.map((l) => (
              <Line l={l} />
            ))}
            {b.more > 0 && <li class="hist__line hist__line--more">{b.lines.length ? t('y {n} ajustes más', { n: b.more }) : t('{n} ajustes cambiados', { n: b.more })}</li>}
          </ul>
        )}
      </div>
    ))}
  </div>
);

const lineCount = (blocks: HistoryBlock[]) => blocks.reduce((n, b) => n + Math.max(1, b.lines.length + (b.more > 0 ? 1 : 0)), 0);

/** Message of a failed call about a version: it may have been rotated out while the page was open. */
const goneText = (e: unknown) => ((e as ApiError).status === 404 ? t('Esa versión ya no se guarda. Recarga la página.') : (e as ApiError).message);

/**
 * Shows what going back to a backup would change and, once confirmed, does it. Resolves to the restored config, or
 * null when nothing was done. `keepLists`: a step back in the history; a copy restored whole brings its lists.
 */
export async function confirmRestore(id: string, title: string, dirty: boolean, keepLists: boolean): Promise<StoredConfig | null> {
  try {
    const p = await api.backupPreview(id, keepLists);
    const blocks = await blocksOf(p);
    if (!blocks.length && !dirty) {
      toast(t('Esa versión es igual que la de ahora: no hay nada que cambiar.'), 'info', 5000);
      return null;
    }
    const names = (what: 'added' | 'removed') => blocks.filter((b) => b.screen === what).map((b) => b.title).join(', ');
    const back = names('added');
    const gone = names('removed');
    const ok = await confirmDialog({
      title,
      body: (
        <>
          <p>{t('Esto es lo que cambia respecto a la configuración de ahora:')}</p>
          <div class="hist-preview" tabIndex={0}>
            {blocks.length ? <Changes blocks={blocks} /> : <span class="muted">{t('Nada')}</span>}
            {p.more > 0 && <p class="muted small">{t('y {n} cambios más', { n: p.more })}</p>}
          </div>
          {back && <Callout kind="warn">{t('Vuelve con un enlace privado nuevo: {list}. Hay que abrirlo o vincular otra vez el dispositivo.', { list: back })}</Callout>}
          {gone && <Callout kind="warn">{t('Se quita: {list}. Su enlace y sus dispositivos vinculados dejan de funcionar.', { list: gone })}</Callout>}
          {p.repaired > 0 && <p class="muted small">{t('{n} valores antiguos ya no son válidos y se corrigen.', { n: p.repaired })}</p>}
          <p class="small">{keepLists ? t('Las listas de tareas y de la compra se quedan como están ahora.') : t('Las listas de tareas y de la compra vuelven también a como estaban en la copia.')}</p>
          {dirty && <p class="err-text">{t('Perderás los cambios sin guardar.')}</p>}
          <p class="muted small">{t('Lo de ahora queda en el historial, así que puedes deshacerlo.')}</p>
        </>
      ),
      confirm: t('Volver a esta versión'),
    });
    if (!ok) return null;
    const r = await api.restoreBackup(id, keepLists);
    if (r.repaired?.length) toast(t('Versión recuperada · se corrigieron {n} valores no válidos (ver Actividad)', { n: r.repaired.length }), 'info', 6000);
    else toast(t('Versión recuperada · las pantallas se actualizan solas'));
    return r.config;
  } catch (e) {
    toast(goneText(e), 'error');
    return null;
  }
}

function Entry({ e, blocks, failed, busy, onBack }: { e: HistoryEntry; blocks: HistoryBlock[] | undefined; failed: boolean; busy: boolean; onBack: () => void }) {
  const [open, setOpen] = useState(false);
  const total = blocks ? lineCount(blocks) : 0;
  const who = e.actors.map(actorLabel).join(', ');
  const kind = e.reason === 'restore' ? t('Vuelta a una versión anterior') : e.reason === 'import' ? t('Importación') : e.reason === 'migration' ? t('Paso al formato nuevo') : '';
  return (
    <li class={`hist ${e.restoreId ? '' : 'is-current'}`}>
      <span class="hist__mark" aria-hidden="true">
        <Icon name={e.reason === 'restore' ? 'history' : e.reason === 'import' ? 'upload' : 'check'} size={13} />
      </span>
      <div class="hist__main">
        <div class="hist__head">
          <span class="hist__when">
            <strong>{fmtTime(e.at)}</strong>
            {who && <span class="muted"> · {who}</span>}
            {e.saves > 1 && <span class="muted"> · {t('{n} guardados seguidos', { n: e.saves })}</span>}
          </span>
          {kind && <span class="badge badge--soft">{kind}</span>}
          {!e.restoreId && <span class="badge badge--ok">{t('Versión de ahora')}</span>}
        </div>
        {failed ? (
          <p class="muted small">{t('No se pudo saber qué cambió.')}</p>
        ) : !blocks ? (
          <div class="skeleton hist__wait" />
        ) : !blocks.length ? (
          <p class="muted small">{t('Sin cambios en los ajustes.')}</p>
        ) : (
          <>
            {total > SHORT && !open ? (
              <p class="hist__sum">{historySummary(blocks)}</p>
            ) : (
              <Changes blocks={blocks} />
            )}
            {total > SHORT && (
              <button type="button" class="link-btn small" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? t('Ver menos') : t('Ver todo')}
              </button>
            )}
          </>
        )}
      </div>
      {e.restoreId && (
        <Button size="sm" icon="history" loading={busy} onClick={onBack} class="hist__back">
          {t('Volver a esta versión')}
        </Button>
      )}
    </li>
  );
}

const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** `version`: changes when the config or the copies did (the list is asked for again). */
export function HistoryCard({ version, dirty, onRestored }: { version: string; dirty: boolean; onRestored: (c: StoredConfig) => void }) {
  const [list, setList] = useState<HistoryResponse | null>(null);
  const [err, setErr] = useState('');
  const [max, setMax] = useState(PAGE);
  const [busy, setBusy] = useState('');
  // what each save changed; the key says between which two versions, so a new save asks for the newest one again
  const [known, setKnown] = useState<Record<string, HistoryBlock[] | null>>({});
  const asked = useRef(new Set<string>());
  const keyOf = (e: HistoryEntry) => `${e.id}|${e.restoreId ?? version}`;

  useEffect(() => {
    let live = true;
    api.history().then(
      (r) => live && (setList(r), setErr('')),
      (e) => live && setErr((e as ApiError).message),
    );
    return () => {
      live = false;
    };
  }, [version]);

  const shown = list?.entries.slice(0, max) ?? [];
  const wanted = shown.map(keyOf).join('\n');
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const e of shown) {
        const k = keyOf(e);
        if (!live) return;
        if (asked.current.has(k)) continue;
        asked.current.add(k);
        let blocks: HistoryBlock[] | null = null;
        try {
          const c = await api.historyChanges(e.id);
          if (!c.unreadable) blocks = await blocksOf(c);
        } catch {
          /* null: said in the entry */
        }
        setKnown((m) => ({ ...m, [k]: blocks }));
      }
    })();
    return () => {
      live = false;
    };
  }, [wanted]);

  const back = async (id: string, title: string) => {
    setBusy(id);
    const c = await confirmRestore(id, title, dirty, true);
    setBusy('');
    if (c) onRestored(c);
  };

  const today = todayIn();
  return (
    <Card title={t('Historial de cambios')} icon="history" id="bk-history" desc={t('Qué cambió cada vez que se guardó. Puedes volver a cualquiera de estas versiones; se conservan las 20 últimas copias.')}>
      {err && !list ? (
        <Callout kind="error">{err}</Callout>
      ) : !list ? (
        <div class="skeleton-list">
          <div class="skeleton" />
          <div class="skeleton" />
        </div>
      ) : !list.entries.length ? (
        <Empty icon="history" title={t('Todavía no hay cambios')}>
          {t('Aparecerán aquí cuando guardes.')}
        </Empty>
      ) : (
        <ul class="hist-list">
          {shown.map((e, i) => {
            const day = dayOf(e.at);
            const k = keyOf(e);
            return (
              <>
                {(i === 0 || dayOf(shown[i - 1].at) !== day) && <li class="hist-day">{day === today ? t('Hoy') : fmtDay(day, { year: 'auto' })}</li>}
                <Entry
                  key={e.id}
                  e={e}
                  blocks={known[k] ?? undefined}
                  failed={known[k] === null}
                  busy={!!e.restoreId && busy === e.restoreId}
                  onBack={() => void back(e.restoreId!, t('¿Volver a la versión del {date}?', { date: fmtDateTime(e.at) }))}
                />
              </>
            );
          })}
          {list.first && shown.length === list.entries.length && (
            <li class="hist hist--first">
              <span class="hist__mark" aria-hidden="true">
                <Icon name="archive" size={13} />
              </span>
              <div class="hist__main">
                <span class="hist__when">{t('Antes de estos cambios')}</span>
              </div>
              <Button size="sm" icon="history" loading={busy === list.first.restoreId} class="hist__back" onClick={() => void back(list.first!.restoreId, t('¿Volver a la versión de antes de estos cambios?'))}>
                {t('Volver a esta versión')}
              </Button>
            </li>
          )}
        </ul>
      )}
      {list && shown.length < list.entries.length && (
        <div class="center">
          <Button variant="ghost" onClick={() => setMax(max + PAGE)}>
            {t('Cargar más')}
          </Button>
        </div>
      )}
    </Card>
  );
}
