// A person's own dashboard on the phone (/my/<link>, or /my): family access (#16). No admin login. The private link
// or a code shown on one of the screens gets this phone a token of its own (header X-Member-Token), kept in this
// browser; the page then shows only what the admin allows this person: a message to the screens, privacy mode, night
// or day mode, a to-do and an event on the local calendar. Works over plain http on the home network (no service
// worker, no clipboard, no crypto API). The server checks every action again, so what the page shows is only a guide.
import { colon } from '../shared/colon';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { EventDraftRepeat, EventImportResult, EventImportSaved, MemberAuthResponse, MemberState } from '../shared/types';
import { chipColors } from '../display/color';
import { moneySteps, moneyText } from '../shared/money';
import { getLang, initialLang, locale, setLang, t } from './i18n';
import { forgetLists, ListsClient } from '../lists/client';
import { listTexts } from '../lists/i18n';
import { ListLinks, ListPage, useListRoute, useLists } from '../lists/Lists';
import { ImportFlow, type ImportCalls } from '../import/Import';
import { TimersCard } from '../timers/TimersCard';
import '../shared/emoji-font.css';
import './styles.css';

const LS_TOKEN = 'marco.member.token';
const REFRESH_MS = 60_000;
const CODE_LENGTH = 6;
const CODE_CHARS = /[^23456789ABCDEFGHJKMNPQRSTUVWXYZ]/g;

// ---- the token ----

const readToken = (): string | null => {
  try {
    return localStorage.getItem(LS_TOKEN);
  } catch {
    return null;
  }
};
const saveToken = (v: string | null) => {
  try {
    if (v) localStorage.setItem(LS_TOKEN, v);
    else localStorage.removeItem(LS_TOKEN);
  } catch {
    /* a private window: the token lives as long as the page */
  }
};
let token = readToken();

/** The link in the path (/my/<link>) and a code in the fragment (#code=…, from the QR code on a screen). */
function readStart(): { link: string | null; code: string | null } {
  const m = location.pathname.match(/^\/my\/([^/?#]+)/);
  const c = location.hash.match(/^#code=([A-Za-z0-9]+)/);
  return { link: m ? decodeURIComponent(m[1]) : null, code: c ? c[1].toUpperCase() : null };
}
const START = readStart();
// the link and the code are used once: neither stays in the address bar or the history entry
// (?lang= only sets the texts and goes with them)
if (START.link || START.code || location.search) history.replaceState(null, '', '/my');

// ---- API ----

class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers['X-Member-Token'] = token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method, headers, cache: 'no-store', credentials: 'omit', signal, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(res.status, data?.code || data?.error || `http_${res.status}`);
  return data as T;
}

const api = {
  redeem: (link: string) => call<MemberAuthResponse>('POST', '/api/member/redeem', { link, token: token ?? undefined }),
  pair: (code: string) => call<MemberAuthResponse>('POST', '/api/member/pair', { code }),
  state: () => call<MemberState>('GET', '/api/member/state'),
  message: (text: string, screens: string[], durationSec: number) => call<{ ok: true; delivered: number }>('POST', '/api/member/message', { text, screens, durationSec }),
  privacy: (mode: 'on' | 'off') => call<{ ok: true; privacy: { on: number; total: number } }>('POST', '/api/member/privacy', { mode }),
  night: (mode: 'on' | 'off' | 'auto', screens: string[]) => call<{ ok: true; delivered: number }>('POST', '/api/member/night', { mode, screens }),
  todo: (text: string, list?: string) => call<{ ok: true }>('POST', '/api/member/todo', list ? { text, list } : { text }),
  event: (b: { title: string; date: string; allDay: boolean; startTime?: string; endTime?: string; calendar?: string; memberId?: string | null; repeat?: EventDraftRepeat }) => call<{ ok: true }>('POST', '/api/member/event', b),
  forget: () => call<{ ok: true }>('POST', '/api/member/forget', {}),
  // events from a photo, a PDF or a text (web/import)
  readDocument: (body: unknown, signal: AbortSignal) => call<EventImportResult>('POST', '/api/member/import/read', body, signal),
  saveImport: (body: unknown) => call<EventImportSaved>('POST', '/api/member/import/save', body),
  // #53: a kid's stars (their own member only: the server never takes a member from here)
  goal: (rewardId: string | null) => call<{ ok: true; state: MemberState }>('POST', '/api/member/goal', { rewardId }),
  ask: (rewardId: string) => call<{ ok: true; state: MemberState }>('POST', '/api/member/ask', { rewardId }),
  unask: (id: string) => call<{ ok: true; state: MemberState }>('POST', '/api/member/unask', { id }),
  // #82: stars into pocket money, with a grown-up's approval
  moneyAsk: (stars: number) => call<{ ok: true; state: MemberState }>('POST', '/api/member/money/ask', { stars }),
  moneyUnask: (id: string) => call<{ ok: true; state: MemberState }>('POST', '/api/member/money/unask', { id }),
};

/** The household's own lists (web/lists), for a person with their permission. */
const LISTS = '/api/member/lists';
const LISTS_KEPT = 'marco.member.lists';
const newLists = () => new ListsClient({ base: LISTS, call, storage: LISTS_KEPT, owner: token ?? '' });

/** The text of an error, in the person's language. */
function errorText(e: unknown): string {
  const code = e instanceof ApiError ? e.code : '';
  const map: Record<string, string> = {
    network: 'Sin conexión. Comprueba la red e inténtalo otra vez.',
    rate_limited: 'Demasiados intentos. Espera un poco y vuelve a probar.',
    not_allowed: 'Ya no tienes permiso para esto.',
    invalid_code: 'Ese código no vale o ya ha caducado. Pide uno nuevo.',
    invalid_link: 'Este enlace ya no funciona. Pide uno nuevo.',
    device_limit: 'Ya hay demasiados móviles con tu acceso. Pide que quiten alguno.',
    text_required: 'Escribe algo primero.',
    text_too_long: 'Es demasiado largo.',
    title_required: 'Escribe un título.',
    title_too_long: 'El título es demasiado largo.',
    bad_date: 'Elige una fecha válida.',
    bad_time: 'Revisa las horas: el final va después del inicio.',
    todo_full: 'La lista de tareas está llena.',
    events_full: 'El calendario local está lleno.',
    calendar_off: 'El calendario local está apagado.',
    // an event for a Google, Microsoft or CalDAV calendar (B1)
    offline: 'El calendario no responde. No se ha añadido: prueba dentro de un rato.',
    no_permission: 'La cuenta no deja escribir en ese calendario.',
    read_only: 'La cuenta no deja escribir en ese calendario.',
    reconnect: 'Hay que volver a vincular la cuenta de ese calendario en el panel de Marco.',
    bad_repeat: 'Revisa la fecha y la hora.',
    announcements_full: 'Ya hay demasiados avisos en las pantallas. Prueba dentro de un rato.',
    not_enough: 'Todavía te faltan estrellas.',
    too_many_requests: 'Hay demasiados premios pedidos. Espera a que un adulto responda.',
    requests_off: 'Pedir premios está apagado.',
    unknown_reward: 'Ese premio ya no está.',
    not_found: 'Ya está respondido.',
    bad_amount: 'Esa cantidad no vale.',
    money_off: 'La paga está apagada.',
    exchange_off: 'Ahora no se pueden cambiar estrellas por dinero.',
  };
  return t(map[code] ?? 'No se pudo hacer. Inténtalo otra vez.');
}

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function minutesLabel(sec: number): string {
  if (sec < 3600) return t('{n} min', { n: Math.round(sec / 60) });
  return t('{n} h', { n: Math.round(sec / 3600) });
}

// ---- pieces ----

type Flash = { kind: 'ok' | 'error'; text: string } | null;

/** One feedback line under a card's button, cleared after a while. */
function useFlash(): [Flash, (f: Flash) => void] {
  const [flash, setFlash] = useState<Flash>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (f: Flash) => {
    setFlash(f);
    if (timer.current) clearTimeout(timer.current);
    if (f) timer.current = setTimeout(() => setFlash(null), 6000);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return [flash, set];
}

function FlashLine({ flash }: { flash: Flash }) {
  if (!flash) return <p class="m-flash" aria-live="polite" />;
  return (
    <p class={`m-flash is-${flash.kind}`} aria-live="polite">
      {flash.kind === 'ok' ? '✓ ' : ''}
      {flash.text}
    </p>
  );
}

function Card({ id, emoji, title, children }: { id: string; emoji: string; title: string; children: preact.ComponentChildren }) {
  return (
    <section class="m-card" aria-labelledby={id}>
      <h2 id={id} class="m-h2">
        <span aria-hidden="true">{emoji}</span> {title}
      </h2>
      {children}
    </section>
  );
}

function MessageCard({ st, onLost }: { st: MemberState; onLost: (e: unknown) => boolean }) {
  const [text, setText] = useState('');
  const [screens, setScreens] = useState<string[]>([]);
  const [secs, setSecs] = useState(st.durations.includes(600) ? 600 : st.durations[0]);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useFlash();
  const toggle = (id: string) => setScreens((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const send = async (e: Event) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await api.message(text.trim(), screens, secs);
      setText('');
      setFlash({ kind: 'ok', text: t('Mensaje enviado') });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id="m-msg" emoji="💬" title={t('Mensaje a las pantallas')}>
      <form onSubmit={send}>
        <textarea
          class="m-input m-textarea"
          maxLength={200}
          rows={3}
          value={text}
          placeholder={t('Por ejemplo: la cena está lista')}
          aria-label={t('Mensaje')}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
        {st.screens.length > 1 && (
          <div class="m-chips" role="group" aria-label={t('Pantallas')}>
            <button type="button" class={`m-chip${screens.length === 0 ? ' is-on' : ''}`} aria-pressed={screens.length === 0} onClick={() => setScreens([])}>
              {t('Todas')}
            </button>
            {st.screens.map((s) => (
              <button type="button" class={`m-chip${screens.includes(s.id) ? ' is-on' : ''}`} aria-pressed={screens.includes(s.id)} onClick={() => toggle(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
        )}
        <div class="m-chips" role="group" aria-label={t('Cuánto tiempo')}>
          {st.durations.map((d) => (
            <button type="button" class={`m-chip${secs === d ? ' is-on' : ''}`} aria-pressed={secs === d} onClick={() => setSecs(d)}>
              {minutesLabel(d)}
            </button>
          ))}
        </div>
        <button type="submit" class="m-btn m-btn-primary" disabled={busy || !text.trim()}>
          {busy ? t('Enviando…') : t('Enviar')}
        </button>
      </form>
      <FlashLine flash={flash} />
    </Card>
  );
}

function PrivacyCard({ st, onLost, onChange }: { st: MemberState; onLost: (e: unknown) => boolean; onChange: (p: { on: number; total: number }) => void }) {
  const [busy, setBusy] = useState('');
  const [flash, setFlash] = useFlash();
  const p = st.privacy ?? { on: 0, total: 0 };
  const run = async (mode: 'on' | 'off') => {
    setBusy(mode);
    try {
      const r = await api.privacy(mode);
      onChange(r.privacy);
      setFlash({ kind: 'ok', text: mode === 'on' ? t('Modo privado activado') : t('Modo privado desactivado') });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy('');
    }
  };
  return (
    <Card id="m-priv" emoji="🔒" title={t('Modo privado')}>
      <p class="m-muted">
        {p.on === 0 ? t('Ahora no hay ninguna pantalla en modo privado.') : p.on === p.total ? t('Todas las pantallas están en modo privado.') : t('{on} de {total} pantallas en modo privado.', { on: p.on, total: p.total })}
      </p>
      <div class="m-row">
        <button type="button" class={`m-btn${p.on === p.total && p.total ? ' is-current' : ''}`} disabled={!!busy} onClick={() => void run('on')}>
          {t('Activar')}
        </button>
        <button type="button" class={`m-btn${p.on === 0 ? ' is-current' : ''}`} disabled={!!busy} onClick={() => void run('off')}>
          {t('Desactivar')}
        </button>
      </div>
      <FlashLine flash={flash} />
    </Card>
  );
}

/** What the night card says once it worked. `screen`: the name of the one screen picked, '' = all of them. */
function nightDone(mode: 'on' | 'off' | 'auto', screen: string): string {
  if (!screen) return mode === 'on' ? t('Pantallas en modo noche') : mode === 'off' ? t('Pantallas en modo día') : t('Pantallas en modo automático');
  const vars = { screen };
  return mode === 'on' ? t('{screen}: modo noche', vars) : mode === 'off' ? t('{screen}: modo día', vars) : t('{screen}: modo automático', vars);
}

function NightCard({ st, onLost }: { st: MemberState; onLost: (e: unknown) => boolean }) {
  const [busy, setBusy] = useState('');
  const [screen, setScreen] = useState('');
  const [flash, setFlash] = useFlash();
  const list = st.nightScreens ?? [];
  // a screen taken away since it was picked: back to all of them
  const picked = list.some((s) => s.id === screen) ? screen : '';
  const run = async (mode: 'on' | 'off' | 'auto') => {
    setBusy(mode);
    try {
      await api.night(mode, picked ? [picked] : []);
      setFlash({ kind: 'ok', text: nightDone(mode, list.find((s) => s.id === picked)?.name ?? '') });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy('');
    }
  };
  return (
    <Card id="m-night" emoji="🌙" title={t('Noche o día')}>
      {list.length > 1 && (
        <div class="m-chips" role="group" aria-label={t('Pantallas')}>
          <button type="button" class={`m-chip${picked === '' ? ' is-on' : ''}`} aria-pressed={picked === ''} onClick={() => setScreen('')}>
            {t('Todas las pantallas')}
          </button>
          {list.map((s) => (
            <button type="button" class={`m-chip${picked === s.id ? ' is-on' : ''}`} aria-pressed={picked === s.id} onClick={() => setScreen(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      {list.length === 1 && <p class="m-muted">{t('En la pantalla {screen}.', { screen: list[0].name })}</p>}
      <div class="m-row m-row-3">
        {(
          [
            ['on', '🌙', 'Noche'],
            ['off', '☀️', 'Día'],
            ['auto', '🕑', 'Auto'],
          ] as const
        ).map(([mode, emoji, label]) => (
          <button type="button" class="m-btn m-btn-stack" disabled={!!busy} onClick={() => void run(mode)}>
            <span aria-hidden="true">{emoji}</span>
            <span>{t(label)}</span>
          </button>
        ))}
      </div>
      <FlashLine flash={flash} />
    </Card>
  );
}

function TodoCard({ st, onLost }: { st: MemberState; onLost: (e: unknown) => boolean }) {
  const lists = st.todoLists ?? [];
  const [list, setList] = useState('');
  // a list taken away since it was picked: back to Marco's own
  const picked = lists.some((l) => l.id === list) ? list : '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useFlash();
  const add = async (e: Event) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await api.todo(text.trim(), picked);
      setText('');
      setFlash({ kind: 'ok', text: t('Tarea añadida') });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id="m-todo" emoji="✅" title={t('Nueva tarea')}>
      <form onSubmit={add} class="m-inline">
        <input class="m-input" maxLength={200} value={text} placeholder={t('Ej.: comprar pan')} aria-label={t('Tarea')} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button type="submit" class="m-btn m-btn-primary" disabled={busy || !text.trim()}>
          {t('Añadir')}
        </button>
      </form>
      {lists.length > 0 && (
        <div class="m-chips" role="group" aria-label={t('Listas')}>
          {[{ id: '', name: 'Marco' }, ...lists].map((l) => (
            <button type="button" class={`m-chip${picked === l.id ? ' is-on' : ''}`} aria-pressed={picked === l.id} onClick={() => setList(l.id)}>
              {l.name || 'Home Assistant'}
            </button>
          ))}
        </div>
      )}
      <FlashLine flash={flash} />
    </Card>
  );
}

type Repeat = 'none' | 'daily' | 'weekly' | 'fortnight' | 'monthly' | 'yearly';
const REPEATS: [Repeat, string][] = [['none', 'Nunca'], ['daily', 'Cada día'], ['weekly', 'Cada semana'], ['fortnight', 'Cada 2 semanas'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];
/** What the server stores: every day is every week on its seven days. */
const repeatOf = (r: Repeat): EventDraftRepeat => ({
  freq: r === 'daily' || r === 'fortnight' ? 'weekly' : r, interval: r === 'fortnight' ? 2 : 1, until: null, weekdays: r === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : [],
});

function EventCard({ st, onLost, onImport }: { st: MemberState; onLost: (e: unknown) => boolean; onImport: () => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr());
  const [allDay, setAllDay] = useState(true);
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('19:00');
  // an older server only has its own calendar
  const calendars = st.calendars ?? [];
  const members = st.members ?? [];
  const [calendar, setCalendar] = useState('');
  const [who, setWho] = useState(st.memberId ?? '');
  const [repeat, setRepeat] = useState<Repeat>('none');
  const canAdd = st.calendars ? calendars.length > 0 : st.calendarOn;
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useFlash();
  const add = async (e: Event) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const to = calendars.some((c) => c.id === calendar) ? calendar : calendars[0]?.id;
      await api.event({ title: title.trim(), date, allDay, ...(allDay ? {} : { startTime: start, endTime: end }), ...(to ? { calendar: to, memberId: who || null, repeat: repeatOf(repeat) } : {}) });
      setTitle('');
      setRepeat('none');
      const when = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
      setFlash({ kind: 'ok', text: t('Evento añadido: {when}', { when }) });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id="m-event" emoji="📅" title={t('Nuevo evento')}>
      {!canAdd && <p class="m-muted">{t('El calendario local está apagado.')}</p>}
      {canAdd && st.reader && (
        <button type="button" class="m-btn m-btn-doc" onClick={onImport}>
          <span aria-hidden="true">📄</span> {st.reader.ready ? t('De una foto, un PDF o un texto') : t('De un texto o un PDF')}
        </button>
      )}
      <form onSubmit={add} class="m-form">
        <input class="m-input" maxLength={120} value={title} placeholder={t('Por ejemplo: dentista')} aria-label={t('Título')} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
        <label class="m-field">
          <span>{t('Fecha')}</span>
          <input class="m-input" type="date" value={date} required onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="m-check">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay((e.target as HTMLInputElement).checked)} />
          <span>{t('Todo el día')}</span>
        </label>
        {!allDay && (
          <div class="m-row">
            <label class="m-field">
              <span>{t('Empieza')}</span>
              <input class="m-input" type="time" value={start} required onInput={(e) => setStart((e.target as HTMLInputElement).value)} />
            </label>
            <label class="m-field">
              <span>{t('Termina')}</span>
              <input class="m-input" type="time" value={end} onInput={(e) => setEnd((e.target as HTMLInputElement).value)} />
            </label>
          </div>
        )}
        {calendars.length > 0 && (
          <label class="m-field">
            <span>{t('Se repite')}</span>
            <select class="m-input" value={repeat} onChange={(e) => setRepeat(e.currentTarget.value as Repeat)}>
              {REPEATS.map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
            </select>
          </label>
        )}
        {calendars.length > 0 && members.length > 0 && (
          <label class="m-field">
            <span>{t('De quién es')}</span>
            <select class="m-input" value={who} onChange={(e) => setWho(e.currentTarget.value)}>
              <option value="">{t('De todos')}</option>
              {members.map((m) => <option key={m.id} value={m.id}>{`${m.avatar} ${m.name}`.trim()}</option>)}
            </select>
          </label>
        )}
        {calendars.length > 1 && (
          <label class="m-field">
            <span>{t('Calendario')}</span>
            <select class="m-input" value={calendars.some((c) => c.id === calendar) ? calendar : calendars[0].id} onChange={(e) => setCalendar(e.currentTarget.value)}>
              {calendars.map((c) => <option key={c.id} value={c.id}>{`${c.emoji} ${c.name}`.trim()}</option>)}
            </select>
          </label>
        )}
        <button type="submit" class="m-btn m-btn-primary" disabled={busy || !title.trim() || !date || !canAdd}>
          {t('Añadir al calendario')}
        </button>
      </form>
      <FlashLine flash={flash} />
    </Card>
  );
}

// ---- screens ----

function CodeEntry({ onIn, notice }: { onIn: (r: MemberAuthResponse) => void; notice: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e?: Event) => {
    e?.preventDefault();
    if (code.length !== CODE_LENGTH || busy) return;
    setBusy(true);
    setErr('');
    try {
      onIn(await api.pair(code));
    } catch (er) {
      setErr(errorText(er));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main class="m-page m-center">
      <span class="m-big-emoji" aria-hidden="true">
        🏠
      </span>
      <h1>{t('Tu panel de la familia')}</h1>
      {notice && <p class="m-notice">{notice}</p>}
      <p class="m-muted">{t('Pide que muestren tu código en una de las pantallas de casa y escríbelo aquí. También puedes abrir tu enlace privado.')}</p>
      <form onSubmit={submit} class="m-form">
        <input
          class="m-input m-code"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="one-time-code"
          spellcheck={false}
          maxLength={CODE_LENGTH + 2}
          value={code}
          aria-label={t('Código')}
          placeholder="K7M2QX"
          onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase().replace(CODE_CHARS, '').slice(0, CODE_LENGTH))}
        />
        <button type="submit" class="m-btn m-btn-primary" disabled={busy || code.length !== CODE_LENGTH}>
          {busy ? t('Comprobando…') : t('Entrar')}
        </button>
      </form>
      {err && (
        <p class="m-flash is-error" role="alert">
          {err}
        </p>
      )}
    </main>
  );
}

/** The buttons of a card whose calls answer the fresh state: one at a time, with a line on how it went. */
function useStateAction(setSt: (s: MemberState) => void, onLost: (e: unknown) => boolean) {
  const [busy, setBusy] = useState('');
  const [flash, setFlash] = useFlash();
  const run = async (key: string, p: () => Promise<{ state: MemberState }>, ok: string) => {
    if (busy) return;
    setBusy(key);
    try {
      const r = await p();
      setSt(r.state);
      setFlash({ kind: 'ok', text: ok });
    } catch (err) {
      if (!onLost(err)) setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy('');
    }
  };
  return { busy, flash, run };
}

/**
 * A kid's stars (#53): how many, the reward they save for, and every reward with a bar. A reward they have enough
 * stars for can be asked for (a grown-up approves it, the stars come off then); one asked for waits, and can be
 * taken back.
 */
function StarsCard({ s, setSt, onLost }: { s: NonNullable<MemberState['stars']>; setSt: (s: MemberState) => void; onLost: (e: unknown) => boolean }) {
  const { busy, flash, run } = useStateAction(setSt, onLost);
  const goal = s.rewards.find((w) => w.id === s.goal);
  // the goal first, then the rest from the cheapest
  const list = [...s.rewards].sort((a, b) => Number(b.id === s.goal) - Number(a.id === s.goal) || a.cost - b.cost);
  const bar = (cost: number) => <span class="m-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((s.points / cost) * 100))}%` }} /></span>;
  const left = (cost: number) => (s.points >= cost ? t('Ya tienes bastantes') : t('{n} ⭐ para conseguirlo', { n: cost - s.points }));
  return (
    <Card id="m-stars" emoji="⭐" title={t('Mis estrellas')}>
      <p class="m-stars-n">{t('Tienes {n} ⭐', { n: s.points })}</p>
      {goal ? (
        <div class="m-goal">
          <span class="m-goal-t">🎯 {t('Mi meta')}{colon(getLang())}{goal.emoji} {goal.title}</span>
          <span class="m-goal-row">
            {bar(goal.cost)}
            <span class="m-muted">{left(goal.cost)}</span>
          </span>
        </div>
      ) : null}
      {s.rewards.length === 0 ? <p class="m-muted">{t('Todavía no hay premios.')}</p> : null}
      <ul class="m-rewards">
        {list.map((w) => {
          const isGoal = w.id === s.goal;
          const asked = s.asked.find((q) => q.rewardId === w.id);
          const ready = s.points >= w.cost;
          return (
            <li class={`m-reward${isGoal ? ' is-goal' : ''}`}>
              <span class="m-reward-em" aria-hidden="true">
                {w.emoji || '🎁'}
              </span>
              <span class="m-reward-main">
                <span class="m-reward-t">
                  {w.title} <span class="m-muted">· {w.cost} ⭐</span>
                </span>
                <span class="m-goal-row">
                  {bar(w.cost)}
                  <span class="m-muted">{left(w.cost)}</span>
                </span>
              </span>
              <span class="m-reward-btns">
                <button type="button" class="m-btn" disabled={!!busy} onClick={() => void run(`g-${w.id}`, () => api.goal(isGoal ? null : w.id), isGoal ? t('Meta quitada') : t('Meta: {reward}', { reward: w.title }))}>
                  {isGoal ? t('Quitar la meta') : t('Que sea mi meta')}
                </button>
                {asked ? (
                  <button type="button" class="m-btn" disabled={!!busy} onClick={() => void run(`u-${w.id}`, () => api.unask(asked.id), t('Petición retirada'))}>
                    ⏳ {t('Retirar')}
                  </button>
                ) : s.canAsk ? (
                  <button type="button" class="m-btn m-btn-primary" disabled={!!busy || !ready} onClick={() => void run(`a-${w.id}`, () => api.ask(w.id), t('Pedido: {reward}', { reward: w.title }))}>
                    {t('Pedirlo')}
                  </button>
                ) : null}
              </span>
              {asked ? <span class="m-asked">{t('Pedido, espera a un adulto')}</span> : null}
            </li>
          );
        })}
      </ul>
      <FlashLine flash={flash} />
    </Card>
  );
}

const dayText = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), opts).format(new Date(`${iso.slice(0, 10)}T12:00:00`));

/** What an entry of the pocket money was. */
function moneyEntryText(e: NonNullable<MemberState['money']>['last'][number]): string {
  if (e.kind === 'allowance') return t('Paga');
  if (e.kind === 'stars') return t('{stars} ⭐ cambiadas', { stars: e.stars ?? 0 });
  if (e.kind === 'payout') return t('Dado en mano');
  return e.amount < 0 ? t('Dinero quitado') : t('Dinero añadido');
}

/**
 * A kid's pocket money (#82): how much, the next allowance, the last entries, and asking to turn stars into money (a
 * grown-up approves it, the stars come off then), which can be taken back.
 */
function MoneyCard({ m, points, setSt, onLost }: { m: NonNullable<MemberState['money']>; points: number; setSt: (s: MemberState) => void; onLost: (e: unknown) => boolean }) {
  const { busy, flash, run } = useStateAction(setSt, onLost);
  const [picked, setPicked] = useState(0);
  const say = (amount: number, signed = false) => moneyText(amount, m.currency, locale(), signed);
  const steps = m.rate ? moneySteps(m.rate, points) : [];
  const step = steps.find((x) => x.stars === picked) ?? steps[0];
  const { asked } = m;
  return (
    <Card id="m-money" emoji="💰" title={t('Mi dinero')}>
      <p class="m-stars-n">{m.balance < 0 ? t('Te han adelantado {amount}', { amount: say(-m.balance) }) : t('Tienes {amount}', { amount: say(m.balance) })}</p>
      {m.next && <p class="m-muted">{t('Próxima paga: {amount} · {date}', { amount: say(m.next.amount), date: dayText(m.next.date, { weekday: 'long', day: 'numeric', month: 'long' }) })}</p>}
      {m.rate && (
        <div class="m-goal m-money-ask">
          <span class="m-goal-t">{t('Cambiar estrellas por dinero')}</span>
          {asked ? (
            <>
              <span class="m-muted">
                {asked.stars} ⭐ · {t('Pedido, espera a un adulto')}
              </span>
              <button type="button" class="m-btn" disabled={!!busy} onClick={() => void run('unask', () => api.moneyUnask(asked.id), t('Petición retirada'))}>
                ⏳ {t('Retirar')}
              </button>
            </>
          ) : step ? (
            <>
              <span class="m-muted">{t('Lo pides y un adulto lo aprueba. Las estrellas se quitan entonces.')}</span>
              <select class="m-input" value={step.stars} aria-label={t('Cambiar estrellas por dinero')} onChange={(e) => setPicked(Number(e.currentTarget.value))}>
                {steps.map((x) => (
                  <option key={x.stars} value={x.stars}>
                    {`${x.stars} ⭐ = ${say(x.amount)}`}
                  </option>
                ))}
              </select>
              <button type="button" class="m-btn m-btn-primary" disabled={!!busy} onClick={() => void run('ask', () => api.moneyAsk(step.stars), t('Pedido: {reward}', { reward: say(step.amount) }))}>
                {t('Pedirlo')}
              </button>
            </>
          ) : (
            <span class="m-muted">
              {`${m.rate.stars} ⭐ = ${say(m.rate.amount)}`} · {t('{n} ⭐ para conseguirlo', { n: m.rate.stars - points })}
            </span>
          )}
        </div>
      )}
      <FlashLine flash={flash} />
      {m.last.length > 0 && (
        <>
          <h3 class="m-h3">{t('Últimos movimientos')}</h3>
          <ul class="m-money-list">
            {m.last.map((e) => (
              <li key={e.id}>
                <span class="m-money-what">
                  {moneyEntryText(e)}
                  <span class="m-muted">
                    {dayText(e.date ?? e.at, { day: 'numeric', month: 'short' })}
                    {e.note && ` · ${e.note}`}
                  </span>
                </span>
                <b class={e.amount > 0 ? 'is-plus' : ''}>{say(e.amount, true)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Dashboard({ st, setSt, onLost, onForget, onImport, children }: { st: MemberState; setSt: (s: MemberState) => void; onLost: (e: unknown) => boolean; onForget: () => void; onImport: () => void; children?: preact.ComponentChildren }) {
  const c = st.color ? chipColors(st.color) : null;
  const any = st.can.message || st.can.privacy || st.can.night || st.can.todo || st.can.lists || st.can.events;
  return (
    <main class="m-page">
      <header class="m-head" style={c ? ({ '--kc': st.color, '--kc-on': c.onSolid } as Record<string, string>) : undefined}>
        <span class={`m-avatar${st.color ? ' has-color' : ''}`} aria-hidden="true">
          {st.avatar || '🙂'}
        </span>
        <h1>{t('Hola, {name}', { name: st.name })}</h1>
      </header>
      {st.stars && <StarsCard s={st.stars} setSt={setSt} onLost={onLost} />}
      {st.money && <MoneyCard m={st.money} points={st.stars?.points ?? 0} setSt={setSt} onLost={onLost} />}
      {!any && !st.stars && !st.money && <p class="m-card m-muted">{t('Todavía no tienes nada que controlar desde aquí. Pide que te den permisos en el panel.')}</p>}
      {children}
      {st.can.message && st.screens.length > 0 && <MessageCard st={st} onLost={onLost} />}
      {st.can.privacy && <PrivacyCard st={st} onLost={onLost} onChange={(p) => setSt({ ...st, privacy: p })} />}
      {st.can.night && <NightCard st={st} onLost={onLost} />}
      {st.can.todo && <TodoCard st={st} onLost={onLost} />}
      {st.can.events && <EventCard st={st} onLost={onLost} onImport={onImport} />}
      <footer class="m-foot">
        <button type="button" class="m-link" onClick={onForget}>
          {t('Salir en este móvil')}
        </button>
      </footer>
    </main>
  );
}

/** Events from a document, on a page of its own: the phone's back button leaves it. */
function ImportPage({ st, onLost, onBack }: { st: MemberState; onLost: (e: unknown) => boolean; onBack: () => void }) {
  const calls: ImportCalls = {
    read: api.readDocument,
    save: api.saveImport,
    codeOf: (e) => (onLost(e) ? '' : e instanceof ApiError ? e.code : ''),
  };
  return (
    <main class="m-page">
      <h1 class="m-title">{t('Eventos de un documento')}</h1>
      <ImportFlow tr={t} locale={locale()} reader={st.reader!} calendars={st.calendars ?? []} members={st.members ?? []} memberId={st.memberId} calls={calls} onClose={onBack} />
    </main>
  );
}

const IMPORT_HASH = '#/import';
function useImportRoute(): [boolean, () => void, () => void] {
  const [open, setOpen] = useState(location.hash === IMPORT_HASH);
  useEffect(() => {
    const on = () => setOpen(location.hash === IMPORT_HASH);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return [open, () => void (location.hash = IMPORT_HASH), () => {
    history.replaceState(null, '', location.pathname);
    setOpen(false);
  }];
}

function App() {
  const [st, setSt] = useState<MemberState | null>(null);
  const [phase, setPhase] = useState<'loading' | 'code' | 'ready'>('loading');
  const [notice, setNotice] = useState('');

  const take = (s: MemberState) => {
    setLang(s.lang);
    setSt(s);
    setPhase('ready');
  };
  const signedIn = (r: MemberAuthResponse) => {
    token = r.token;
    saveToken(r.token);
    setNotice('');
    take(r.state);
  };
  /** This phone lost its access (revoked, person deleted): back to the code screen. True when that was the error. */
  const lost = (e: unknown) => {
    if (!(e instanceof ApiError) || (e.code !== 'invalid_token' && e.code !== 'token_required')) return false;
    token = null;
    saveToken(null);
    setSt(null);
    setNotice(t('Este móvil ya no tiene acceso. Pide un código nuevo.'));
    setPhase('code');
    return true;
  };

  useEffect(() => {
    void (async () => {
      try {
        if (START.link) return signedIn(await api.redeem(START.link));
        if (START.code) return signedIn(await api.pair(START.code));
      } catch (e) {
        setNotice(errorText(e));
        if (!token) return setPhase('code');
      }
      if (!token) return setPhase('code');
      try {
        take(await api.state());
      } catch (e) {
        if (!lost(e)) {
          setNotice(errorText(e));
          setPhase('code');
        }
      }
    })();
  }, []);

  // fresh permissions when the phone comes back to the page, and every minute while it is open
  useEffect(() => {
    if (phase !== 'ready') return;
    const refresh = () => {
      if (document.visibilityState !== 'visible' || !token) return;
      api.state().then(take).catch((e) => void lost(e));
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [phase]);

  // the lists: from the first moment this phone is in with their permission until it is out
  const mayList = phase === 'ready' && !!st?.can.lists;
  const [lists, setLists] = useState<ListsClient | null>(null);
  const [listId, openList] = useListRoute();
  const [importing, openImport, closeImport] = useImportRoute();
  const listsView = useLists(lists);
  useEffect(() => {
    if (!mayList) return;
    const c = newLists();
    setLists(c);
    c.start();
    return () => {
      // out for good (no permission, no access): what this phone kept of the lists goes too
      c.forget();
      setLists(null);
    };
  }, [mayList]);
  // also when it was out before this page opened (not while the server just does not answer: the token is still there)
  const noLists = phase === 'ready' ? !mayList : phase === 'code' && !token;
  useEffect(() => {
    if (noLists) forgetLists(LISTS_KEPT);
  }, [noLists]);

  const forget = async () => {
    if (!confirm(t('¿Salir en este móvil? Para volver a entrar necesitarás tu enlace o un código nuevo.'))) return;
    try {
      await api.forget();
    } catch {
      /* the token goes from this phone anyway */
    }
    token = null;
    saveToken(null);
    setSt(null);
    setNotice('');
    setPhase('code');
  };

  if (phase === 'loading') return <main class="m-page m-center" aria-busy="true"><div class="m-spinner" /></main>;
  if (phase === 'code' || !st) return <CodeEntry onIn={signedIn} notice={notice} />;
  const tl = listTexts(getLang());
  if (lists && listsView && listId) return <ListPage client={lists} view={listsView} call={call} base={LISTS} id={listId} tr={tl} lang={getLang()} onBack={() => openList('')} onOpen={openList} />;
  if (importing && st.reader) return <ImportPage st={st} onLost={lost} onBack={closeImport} />;
  return (
    <Dashboard st={st} setSt={setSt} onLost={lost} onForget={() => void forget()} onImport={openImport}>
      {listsView && listsView.lists.length > 0 && (
        <Card id="m-lists" emoji="📝" title={tl('Listas')}>
          <ListLinks view={listsView} tr={tl} onOpen={openList} />
        </Card>
      )}
      <TimersCard call={call} base="/api/member/timers" lang={getLang()} names={st.can.message} wrap={(title, body) => <Card id="m-timers" emoji="⏲️" title={title}>{body}</Card>} />
    </Dashboard>
  );
}

setLang(initialLang());
render(<App />, document.getElementById('app')!);
