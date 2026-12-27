// "Events from a photo, a PDF or a text", the same on the phone page (web/member) and in the admin (Eventos locales): pick or
// paste a document, see who will read it, and go through what was found, line by line, before anything is saved. The
// page around it gives the colours (import.css) and the requests.
import { colon } from '../shared/colon';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { DocumentReader, EventDraft, EventDraftRepeat, EventImportRequest, EventImportResult, EventImportSaved, ImportedEvent } from '../shared/types';
import { readFile, SourceProblem, type Picked } from './source';
import './import.css';

export type Tr = (key: string, vars?: Record<string, string | number>) => string;
export interface ImportCalls {
  read: (body: EventImportRequest, signal: AbortSignal) => Promise<EventImportResult>;
  save: (body: { calendar: string; memberId: string | null; events: EventDraft[] }) => Promise<EventImportSaved>;
  /** the code of a failed request (ApiError of either page) */
  codeOf: (e: unknown) => string;
}
interface Props {
  tr: Tr;
  locale: string;
  reader: DocumentReader;
  calendars: { id: string; name: string; emoji: string }[];
  members: { id: string; name: string; avatar: string }[];
  /** whose the events are unless changed */
  memberId?: string | null;
  calls: ImportCalls;
  /** events were added (some may have failed and stay on the page) */
  onSaved?: (n: number) => void;
  /** closes the page or the dialog */
  onClose: () => void;
  /** there is something to lose: a list being reviewed */
  onDirty?: (dirty: boolean) => void;
  /** opens the settings of the reader (the admin only) */
  onSetup?: () => void;
}

/** One line of the review. */
interface Row {
  id: number;
  on: boolean;
  open: boolean;
  dup: boolean;
  quote: string;
  error: string;
  e: EventDraft & { location: string; notes: string };
}

const IMAGES_MAX = 8;
/** Characters of all the pictures together: the server takes 9 MB with the rest of the request. */
const CHARS_MAX = 8_900_000;
/** Texts of the codes of the server (server/eventImport.js) and of source.ts. */
const ERRORS: Record<string, string> = {
  network: 'Sin conexión. Comprueba la red e inténtalo otra vez.',
  not_document: 'Elige una foto, un PDF o un archivo de texto.',
  bad_picture: 'No se pudo abrir esa imagen. Prueba con otra foto.',
  bad_image: 'No se pudo abrir esa imagen. Prueba con otra foto.',
  pdf_locked: 'Ese PDF está protegido y no se puede leer. Haz una foto o una captura de la página.',
  pdf_broken: 'No se pudo abrir ese PDF. Haz una foto o una captura de la página.',
  pdf_scan: 'Ese PDF es un escaneado que no se puede abrir aquí. Haz una foto o una captura de la página.',
  pdf_old_browser: 'Este navegador no puede abrir un PDF. Haz una foto o una captura de la página.',
  pdf_large: 'El archivo es demasiado grande.',
  too_large: 'El documento es demasiado largo. Prueba con menos páginas.',
  needs_provider: 'Para leer fotos hace falta un proveedor de IA. Pega el texto o elige un PDF con texto.',
  busy: 'Ya se está leyendo otro documento. Espera a que termine.',
  rate_limited_here: 'Has leído muchos documentos en una hora. Prueba más tarde.',
  bad_key: 'El proveedor no acepta la clave. Hay que revisarla en el panel de Marco.',
  key_missing: 'Falta la clave del proveedor. Hay que ponerla en el panel de Marco.',
  no_credit: 'La cuenta del proveedor no tiene saldo o ha llegado a su límite.',
  rate_limited: 'El proveedor pide esperar un poco. Prueba dentro de un minuto.',
  model_missing: 'El proveedor no tiene ese modelo. Hay que cambiarlo en el panel de Marco.',
  no_vision: 'El modelo elegido no puede ver fotos. Pega el texto, o cambia de modelo en el panel de Marco.',
  refused: 'El proveedor no ha querido leer este documento.',
  provider_error: 'El proveedor ha fallado. Prueba dentro de un rato.',
  bad_answer: 'La respuesta no se entiende. Prueba otra vez o con otro modelo.',
  timeout: 'Ha tardado demasiado. Prueba otra vez o con menos páginas.',
  unreachable: 'No se pudo conectar con el proveedor.',
  not_local: 'No se pudo conectar con el proveedor.',
  not_public: 'No se pudo conectar con el proveedor.',
  redirect: 'No se pudo conectar con el proveedor.',
  not_allowed: 'Ya no tienes permiso para esto.',
};
/** Why an event was not added. */
const SAVE_ERRORS: Record<string, string> = {
  title_required: 'Falta el título.',
  title_too_long: 'El título es demasiado largo.',
  bad_date: 'Revisa las fechas.',
  bad_time: 'Revisa las horas: el final va después del inicio.',
  bad_repeat: 'Revisa la repetición.',
  text_too_long: 'El lugar o las notas son demasiado largos.',
  events_full: 'El calendario local está lleno.',
  calendar_off: 'El calendario local está apagado.',
  offline: 'El calendario no responde.',
  not_allowed: 'Marco no puede escribir en ese calendario.',
  no_permission: 'Marco no puede escribir en ese calendario.',
  reconnect: 'Hay que volver a vincular la cuenta de ese calendario.',
};
const FAILED = 'No se pudo hacer. Inténtalo otra vez.';

type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'other';
const REPEATS: [Repeat, string][] = [['none', 'Nunca'], ['daily', 'Cada día'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];
const repeatOf = (r: EventDraftRepeat): Repeat =>
  r.freq === 'custom' ? 'other' : r.freq !== 'weekly' ? r.freq : r.weekdays.length === 7 ? 'daily' : r.interval === 1 && r.weekdays.length < 2 ? 'weekly' : 'other';

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(day(v).getTime());
const addDays = (iso: string, n: number) => new Date(day(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);

const fits = (list: Picked[]) => {
  const all = list.flatMap((x) => x.images);
  return all.length <= IMAGES_MAX && all.reduce((n, x) => n + x.length, 0) <= CHARS_MAX;
};

const CONSENT = 'marco.import.reader';
const agreed = (r: DocumentReader) => {
  try {
    return localStorage.getItem(CONSENT) === `${r.name}|${r.host}`;
  } catch {
    return false;
  }
};
const agree = (r: DocumentReader) => {
  try {
    localStorage.setItem(CONSENT, `${r.name}|${r.host}`);
  } catch {
    /* it asks again the next time */
  }
};

const coarse = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const CAMERA = 'M4 8.5h3l1.6-2.5h6.8L17 8.5h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z';
const FILE = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4';
const CROSS = 'M6 6l12 12M18 6L6 18';
const DOWN = 'M6 9.5l6 6 6-6';

export function ImportFlow({ tr, locale, reader, calendars, members, memberId = null, calls, onSaved, onClose, onDirty, onSetup }: Props) {
  const [step, setStep] = useState<'pick' | 'ask' | 'reading' | 'review' | 'done'>('pick');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [text, setText] = useState('');
  const [home, setHome] = useState(false);
  const [opening, setOpening] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<EventImportResult | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [calendar, setCalendar] = useState(calendars[0]?.id ?? '');
  const [who, setWho] = useState(memberId ?? '');
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(0);
  const [over, setOver] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const shot = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => onDirty?.(step === 'review' && rows.length > 0), [step, rows.length > 0]);
  // each step starts at its top, for the eyes and for a screen reader
  useEffect(() => {
    if (step === 'pick' && !error) return;
    top.current?.scrollIntoView({ block: 'nearest' });
    top.current?.focus({ preventScroll: true });
  }, [step]);

  const images = picked.flatMap((p) => p.images);
  const words = [text.trim(), ...picked.map((p) => p.text)].filter(Boolean).join('\n\n').slice(0, 40_000);
  // pictures only a provider can read; a text may stay here
  const local = !images.length && (!reader.ready || home);
  const goesOut = !local && reader.ready && reader.leaves;

  const take = async (list: Iterable<File> | null | undefined) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    setError('');
    setOpening((n) => n + all.length);
    for (const f of all) {
      try {
        const p = await readFile(f);
        setPicked((cur) => (fits([...cur, p]) ? [...cur, p] : (setError('too_large'), cur)));
      } catch (e) {
        setError(e instanceof SourceProblem ? e.code : 'bad_picture');
      }
      setOpening((n) => n - 1);
    }
  };
  const fromInput = (e: Event) => {
    const el = e.currentTarget as HTMLInputElement;
    void take(el.files ? [...el.files] : []);
    el.value = '';
  };

  const read = async () => {
    setStep('reading');
    setError('');
    const c = new AbortController();
    abort.current = c;
    try {
      const r = local && reader.own
        // on demand: the word lists of ten languages, which the page of a server at home never needs
        ? await (await import('./readHere')).readHere(words, reader.own, (found) => calls.read({ local: true, found }, c.signal))
        : await calls.read({ ...(words ? { text: words } : {}), ...(images.length ? { images } : {}), ...(local ? { local: true } : {}) }, c.signal);
      if (c.signal.aborted) return;
      setResult(r);
      setRows(r.events.map((e: ImportedEvent, id) => {
        const { quote, dup, ...draft } = e;
        return { id, on: !dup, open: false, dup: dup === true, quote, error: '', e: draft };
      }));
      setStep('review');
    } catch (e) {
      if (c.signal.aborted) return;
      setError(calls.codeOf(e));
      setStep('pick');
    }
  };
  const start = () => {
    if (goesOut && !agreed(reader)) setStep('ask');
    else void read();
  };
  const cancel = () => {
    abort.current?.abort();
    setStep('pick');
  };

  const change = (id: number, patch: Partial<Row> | ((e: Row['e']) => Partial<Row['e']>)) =>
    setRows((l) => l.map((r) => (r.id !== id ? r : typeof patch === 'function' ? { ...r, on: true, error: '', e: { ...r.e, ...patch(r.e) } } : { ...r, ...patch })));

  const chosen = rows.filter((r) => r.on);
  const save = async () => {
    if (!chosen.length || saving) return;
    setSaving(true);
    setError('');
    try {
      const { results } = await calls.save({ calendar, memberId: who || null, events: chosen.map((r) => r.e) });
      const bad = new Map<number, string>();
      results.forEach((x, i) => 'error' in x && bad.set(chosen[i].id, x.error));
      const n = results.length - bad.size;
      if (n) onSaved?.(n);
      setAdded((a) => a + n);
      if (!bad.size) return setStep('done');
      // what went in leaves the list; what did not stays, open, with its reason
      setRows((l) => l.filter((r) => !r.on || bad.has(r.id)).map((r) => (bad.has(r.id) ? { ...r, open: true, error: bad.get(r.id)! } : r)));
    } catch (e) {
      setError(calls.codeOf(e));
    } finally {
      setSaving(false);
    }
  };
  const again = () => {
    setPicked([]);
    setText('');
    setRows([]);
    setResult(null);
    setError('');
    setAdded(0);
    setStep('pick');
  };

  const fmt = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => (isDay(iso) ? new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }).format(day(iso)) : '?');
  const whenOf = (e: Row['e']) => {
    const span = e.endDate > e.date ? `${fmt(e.date)} – ${fmt(e.endDate)}` : fmt(e.date);
    return e.allDay ? `${span} · ${tr('Todo el día')}` : `${span} · ${e.startTime}${e.endTime ? `–${e.endTime}` : ''}`;
  };
  const ruleOf = (e: Row['e']) => {
    const r = repeatOf(e.repeat);
    const days = e.repeat.freq === 'weekly' && r === 'other' ? e.repeat.weekdays.map((d) => fmt(addDays('2026-01-04', d), { weekday: 'short' })).join(', ') : '';
    const name = r === 'none' ? '' : days ? `${tr('Cada semana')}${colon(locale)}${days}` : tr(REPEATS.find((x) => x[0] === r)?.[1] ?? 'Cada semana');
    return name && 'until' in e.repeat && e.repeat.until ? `${name} · ${tr('hasta {date}', { date: fmt(e.repeat.until, { day: 'numeric', month: 'short' }) })}` : name;
  };
  const problem = error && (
    <p class="i-note is-bad" role="alert">
      {tr(ERRORS[error] ?? FAILED)}
    </p>
  );

  if (step === 'done') {
    return (
      <div class="i-root i-end" ref={top} tabIndex={-1} role="status">
        <span class="i-big" aria-hidden="true">✓</span>
        <h3>{added === 1 ? tr('1 evento añadido') : tr('{n} eventos añadidos', { n: added })}</h3>
        <div class="i-actions">
          <button type="button" class="i-btn" onClick={again}>{tr('Leer otro documento')}</button>
          <button type="button" class="i-btn is-main" onClick={onClose}>{tr('Listo')}</button>
        </div>
      </div>
    );
  }

  if (step === 'reading') {
    return (
      <div class="i-root i-end" ref={top} tabIndex={-1} role="status">
        <span class="i-spin" aria-hidden="true" />
        <h3>{tr('Leyendo el documento…')}</h3>
        {!local && !reader.leaves && <p class="i-muted">{tr('Un modelo en casa puede tardar unos minutos.')}</p>}
        <button type="button" class="i-btn" onClick={cancel}>{tr('Cancelar')}</button>
      </div>
    );
  }

  if (step === 'ask') {
    return (
      <div class="i-root i-ask" ref={top} tabIndex={-1}>
        <h3>{tr('El documento sale de casa')}</h3>
        <p>{tr('Para leerlo, Marco lo envía a {name} ({host}). Lo que hagan con él depende de sus condiciones y de la cuenta de quien puso la clave.', { name: reader.name, host: reader.host })}</p>
        <p>{tr('Marco no lo guarda: lo olvida en cuanto tiene la respuesta.')}</p>
        <div class="i-actions">
          <button type="button" class="i-btn" onClick={() => setStep('pick')}>{tr('Cancelar')}</button>
          <button type="button" class="i-btn is-main" onClick={() => (agree(reader), void read())}>{tr('Entendido, enviar')}</button>
        </div>
      </div>
    );
  }

  if (step === 'review') {
    const mine = result?.with === 'local';
    if (!rows.length) {
      return (
        <div class="i-root i-end" ref={top} tabIndex={-1}>
          <h3>{tr('No hay eventos que añadir')}</h3>
          <p class="i-muted">{mine ? tr('Marco no ha encontrado fechas de hoy en adelante en el texto.') : tr('En el documento no se han encontrado fechas de hoy en adelante.')}</p>
          <div class="i-actions"><button type="button" class="i-btn is-main" onClick={() => setStep('pick')}>{tr('Volver')}</button></div>
        </div>
      );
    }
    return (
      <div class="i-root" ref={top} tabIndex={-1}>
        <p class={`i-note${mine ? ' is-warn' : ''}`}>
          {mine ? tr('Leído por Marco sin IA, buscando fechas y horas. Acierta menos: repasa cada evento.') : tr('Leído por {name}. Puede equivocarse: repasa cada evento.', { name: result?.with ?? '' })} {tr('Todavía no se ha guardado nada.')}
        </p>
        <ul class="i-rows">
          {rows.map((r) => (
            <li key={r.id} class={`i-row${r.on ? ' is-on' : ''}${r.error ? ' is-bad' : ''}`}>
              <div class="i-line">
                <label class="i-check">
                  <input type="checkbox" checked={r.on} aria-label={tr('Añadir {title}', { title: r.e.title })} onChange={(e) => change(r.id, { on: e.currentTarget.checked })} />
                </label>
                <button type="button" class="i-sum" aria-expanded={r.open} onClick={() => change(r.id, { open: !r.open })}>
                  <b>{r.e.title || tr('Sin título')}</b>
                  <span class="i-when">{whenOf(r.e)}</span>
                  {(ruleOf(r.e) || r.e.location) && <span class="i-muted">{[ruleOf(r.e), r.e.location].filter(Boolean).join(' · ')}</span>}
                  {r.dup && <span class="i-tag">{tr('Parece que ya está en el calendario')}</span>}
                  {r.error && <span class="i-tag is-bad">{tr(SAVE_ERRORS[r.error] ?? FAILED)}</span>}
                </button>
                <span class={`i-open${r.open ? ' is-open' : ''}`} aria-hidden="true"><Svg d={DOWN} /></span>
              </div>
              {r.open && <Editor tr={tr} row={r} change={(fn) => change(r.id, fn)} />}
            </li>
          ))}
        </ul>
        {!!result?.dropped && <p class="i-muted">{tr('Se han dejado fuera {n} líneas que no eran un evento con su fecha.', { n: result.dropped })}</p>}
        {problem}
        <div class="i-foot">
          {(calendars.length > 1 || members.length > 0) && (
            <div class="i-pair">
              {calendars.length > 1 && (
                <label class="i-field">
                  <span>{tr('Calendario')}</span>
                  <select value={calendar} onChange={(e) => setCalendar(e.currentTarget.value)}>{calendars.map((c) => <option key={c.id} value={c.id}>{`${c.emoji} ${c.name}`.trim()}</option>)}</select>
                </label>
              )}
              {members.length > 0 && (
                <label class="i-field">
                  <span>{tr('De quién es')}</span>
                  <select value={who} onChange={(e) => setWho(e.currentTarget.value)}>
                    <option value="">{tr('De todos')}</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{`${m.avatar} ${m.name}`.trim()}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}
          <div class="i-actions">
            <button type="button" class="i-btn" disabled={saving} onClick={() => setStep('pick')}>{tr('Volver')}</button>
            <button type="button" class="i-btn is-main" disabled={saving || !chosen.length || !calendar} onClick={() => void save()}>
              {saving ? tr('Añadiendo…') : chosen.length === 1 ? tr('Añadir 1 evento') : tr('Añadir {n} eventos', { n: chosen.length })}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const touch = coarse();
  return (
    <div
      class={`i-root${over ? ' is-over' : ''}`} ref={top} tabIndex={-1}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer?.files); }}
      onPaste={(e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void take(f); } }}
    >
      <input ref={shot} type="file" accept="image/*" capture="environment" hidden onChange={fromInput} />
      <input ref={files} type="file" accept={reader.ready ? 'image/*,application/pdf,.pdf,text/plain' : 'application/pdf,.pdf,text/plain'} multiple hidden onChange={fromInput} />
      <div class="i-picks">
        {touch && reader.ready && (
          <button type="button" class="i-pick" onClick={() => shot.current?.click()}>
            <Svg d={CAMERA} />
            <span>{tr('Hacer una foto')}</span>
          </button>
        )}
        <button type="button" class="i-pick" onClick={() => files.current?.click()}>
          <Svg d={FILE} />
          <span>{reader.ready ? tr('Elegir una foto o un PDF') : tr('Elegir un PDF')}</span>
          {!touch && <small>{tr('o suéltalo aquí')}</small>}
        </button>
      </div>
      {(picked.length > 0 || opening > 0) && (
        <ul class="i-files">
          {picked.map((p) => (
            <li key={p.id}>
              {p.images[0] ? <img src={`data:image/jpeg;base64,${p.images[0]}`} alt="" /> : <span class="i-doc"><Svg d={FILE} /></span>}
              <span class="i-name">
                <b>{p.name || tr('Foto')}</b>
                {p.kind === 'pdf' && <small>{p.pages === 1 ? tr('1 página') : tr('{n} páginas', { n: p.pages ?? 0 })} · {p.images.length ? tr('escaneado') : tr('con texto')}</small>}
                {!!p.skipped && <small class="is-bad">{tr('Páginas que no se leen: {n}. Hazles una foto.', { n: p.skipped })}</small>}
              </span>
              <button type="button" class="i-x" aria-label={tr('Quitar {name}', { name: p.name })} onClick={() => setPicked((l) => l.filter((x) => x.id !== p.id))}><Svg d={CROSS} /></button>
            </li>
          ))}
          {opening > 0 && <li><span class="i-spin" aria-hidden="true" /> <span class="i-muted">{tr('Abriendo…')}</span></li>}
        </ul>
      )}
      <label class="i-field">
        <span>{tr('O pega el texto')}</span>
        <textarea rows={picked.length ? 2 : 5} maxLength={40_000} value={text} placeholder={tr('La circular del colegio, el mensaje de la cita, la lista de fechas del club…')} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      {!reader.ready ? (
        <p class="i-note is-warn">
          {reader.own
            ? tr('Sin un proveedor de IA, Marco solo busca fechas y horas en textos y en PDF con texto. Acierta menos, y no lee fotos. El documento no sale de este navegador: Marco solo recibe el título, el día y la hora de cada evento, para ver si ya está en el calendario.')
            : tr('Sin un proveedor de IA, Marco solo busca fechas y horas en textos y en PDF con texto. Acierta menos, y no lee fotos. Nada sale de casa.')}{' '}
          {onSetup && <button type="button" class="i-link" onClick={onSetup}>{tr('Configurar un proveedor')}</button>}
        </p>
      ) : reader.leaves ? (
        <>
          <p class="i-note">
            {!local
              ? tr('Lo lee {name}: el documento sale de casa, a {host}. Marco no lo guarda.', { name: reader.name, host: reader.host })
              : reader.own
                ? tr('Lo lee este navegador, buscando fechas y horas. Acierta menos. El documento no sale de aquí: Marco solo recibe el título, el día y la hora de cada evento, para ver si ya está en el calendario.')
                : tr('Marco lo lee aquí, buscando fechas y horas. Acierta menos, y nada sale de casa.')}
          </p>
          {!images.length && (
            <label class="i-switch">
              <input type="checkbox" checked={home} onChange={(e) => setHome(e.currentTarget.checked)} />
              <span>{tr('No enviar este texto a nadie')}</span>
            </label>
          )}
        </>
      ) : (
        <p class="i-note">{tr('Lo lee {name}, en un ordenador de casa. El documento no sale de aquí y Marco no lo guarda.', { name: reader.name })}</p>
      )}
      {problem}
      <div class="i-actions">
        <button type="button" class="i-btn" onClick={onClose}>{tr('Cancelar')}</button>
        <button type="button" class="i-btn is-main" disabled={opening > 0 || (!images.length && !words)} onClick={start}>{tr('Buscar eventos')}</button>
      </div>
    </div>
  );
}

function Editor({ tr, row, change }: { tr: Tr; row: Row; change: (fn: (e: Row['e']) => Partial<Row['e']>) => void }) {
  const { e, quote } = row;
  const repeat = repeatOf(e.repeat);
  return (
    <div class="i-edit">
      {quote && <blockquote>«{quote}»</blockquote>}
      <label class="i-field">
        <span>{tr('Título')}</span>
        <input type="text" maxLength={120} value={e.title} onInput={(x) => { const v = x.currentTarget.value; change(() => ({ title: v })); }} />
      </label>
      <div class="i-pair">
        <label class="i-field">
          <span>{tr('Fecha')}</span>
          <input type="date" value={e.date} onInput={(x) => { const v = x.currentTarget.value; if (isDay(v)) change((o) => ({ date: v, ...(o.repeat.freq !== 'custom' && o.repeat.until && o.repeat.until < v ? { repeat: { ...o.repeat, until: null } } : {}), endDate: addDays(v, Math.round((day(o.endDate).getTime() - day(o.date).getTime()) / 86_400_000)) })); }} />
        </label>
        <label class="i-field">
          <span>{tr('Hasta')}</span>
          <input type="date" min={e.date} value={e.endDate} onInput={(x) => { const v = x.currentTarget.value; if (isDay(v)) change((o) => ({ endDate: v < o.date ? o.date : v })); }} />
        </label>
      </div>
      <label class="i-switch">
        <input type="checkbox" checked={e.allDay} onChange={(x) => { const v = x.currentTarget.checked; change((o) => (v ? { allDay: true, startTime: '', endTime: '' } : { allDay: false, startTime: o.startTime || '09:00', endTime: o.endTime })); }} />
        <span>{tr('Todo el día')}</span>
      </label>
      {!e.allDay && (
        <div class="i-pair">
          <label class="i-field">
            <span>{tr('Empieza')}</span>
            <input type="time" value={e.startTime} onInput={(x) => { const v = x.currentTarget.value; if (v) change(() => ({ startTime: v })); }} />
          </label>
          <label class="i-field">
            <span>{tr('Termina')}</span>
            <input type="time" value={e.endTime} onInput={(x) => { const v = x.currentTarget.value; change(() => ({ endTime: v })); }} />
          </label>
        </div>
      )}
      <div class="i-pair">
        <label class="i-field">
          <span>{tr('Lugar')}</span>
          <input type="text" maxLength={120} value={e.location} onInput={(x) => { const v = x.currentTarget.value; change(() => ({ location: v })); }} />
        </label>
        <label class="i-field">
          <span>{tr('Se repite')}</span>
          <select
            value={repeat}
            onChange={(x) => {
              const v = x.currentTarget.value as Repeat;
              if (v !== 'other') change((o) => ({ repeat: { freq: v === 'daily' ? 'weekly' : v, interval: 1, until: v !== 'none' && 'until' in o.repeat ? o.repeat.until : null, weekdays: v === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : [] } }));
            }}
          >
            {repeat === 'other' && <option value="other">{tr('Varios días de la semana')}</option>}
            {REPEATS.map(([v, label]) => <option key={v} value={v}>{tr(label)}</option>)}
          </select>
        </label>
      </div>
      {e.repeat.freq !== 'none' && e.repeat.freq !== 'custom' && (
        <label class="i-field">
          <span>{tr('Se repite hasta (opcional)')}</span>
          <input type="date" min={e.date} value={e.repeat.until ?? ''} onInput={(x) => { const v = x.currentTarget.value; change((o) => (o.repeat.freq === 'custom' ? {} : { repeat: { ...o.repeat, until: isDay(v) ? v : null } })); }} />
        </label>
      )}
      <label class="i-field">
        <span>{tr('Notas')}</span>
        <textarea rows={2} maxLength={1000} value={e.notes} onInput={(x) => { const v = x.currentTarget.value; change(() => ({ notes: v })); }} />
      </label>
    </div>
  );
}
