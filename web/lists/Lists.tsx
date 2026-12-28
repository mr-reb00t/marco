// The household's own lists as a phone and the admin draw them (web/lists/client.ts keeps them): a list with its items by
// aisle or in order, the ticked ones at the bottom, the add box with one-tap suggestions, the sheet of one item and the
// ingredients of the week's meals. Made for one hand in a shop: whole rows tick, the add box stays at the bottom of the
// phone. The page around it gives the colours (lists.css).
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AisleId, Lang, ListItem, ListOp, ListsState, ListWithItems, MealChoice, MealIngredients, MealSlot } from '../shared/types';
import { AISLE_EMOJI, aisleName } from '../shared/aisles';
import { useDragRows } from '../shared/dragRows';
import { AISLES, byAisle, itemKey, parseItem, qtyLabel, splitItems } from '../../server/core/listsCore.js';
import type { ListsCall, ListsClient, ListsView } from './client';
import type { Tr } from './i18n';
import './lists.css';

export function useLists(client: ListsClient | null): ListsView | null {
  const [, draw] = useState(0);
  useEffect(() => {
    if (!client) return;
    const off = client.subscribe(() => draw((n) => n + 1));
    draw((n) => n + 1);
    return off;
  }, [client]);
  return client?.view() ?? null;
}

const CHECK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5.5 12.5l4.2 4.2L18.5 7.8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const GRIP = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {[6, 12, 18].map((y) => [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.7" fill="currentColor" />))}
  </svg>
);
const DOTS = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="5.5" cy="12" r="1.9" fill="currentColor" />
    <circle cx="12" cy="12" r="1.9" fill="currentColor" />
    <circle cx="18.5" cy="12" r="1.9" fill="currentColor" />
  </svg>
);
const PLUS = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
  </svg>
);
const BACK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

export const listEmoji = (l: { emoji: string; kind: string }) => l.emoji || (l.kind === 'shopping' ? '🛒' : '✅');
/** "Por comprar: 5" */
export const listCount = (l: ListWithItems, tr: Tr) => {
  const n = l.items.filter((i) => !i.done).length;
  if (l.kind === 'shopping') return n ? tr('Por comprar: {n}', { n }) : tr('No hay nada que comprar');
  return n ? tr('Pendientes: {n}', { n }) : tr('Nada pendiente');
};

/** The lists as links with what is left on each: the way into a list on a phone page. */
export function ListLinks({ view, tr, onOpen }: { view: ListsView; tr: Tr; onOpen: (id: string) => void }) {
  return (
    <ul class="l-links">
      {view.lists.map((l) => (
        <li key={l.id}>
          <button type="button" class="l-link" onClick={() => onOpen(l.id)}>
            <span class="l-link-em" aria-hidden="true">{listEmoji(l)}</span>
            <span class="l-link-t">
              <b>{l.name}</b>
              <small>{listCount(l, tr)}</small>
            </span>
            <span class="l-link-go" aria-hidden="true">{BACK}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A whole phone page with one list. */
export function ListPage(p: { client: ListsClient; view: ListsView; call: ListsCall; base: string; id: string; tr: Tr; lang: Lang; onBack: () => void; onOpen: (id: string) => void }) {
  const { view, id, tr } = p;
  const list = view.lists.find((l) => l.id === id);
  return (
    <main class="l-root l-page">
      <header class="l-top">
        <button type="button" class="l-icon" aria-label={tr('Volver')} onClick={p.onBack}>{BACK}</button>
        <h1>{list ? `${listEmoji(list)} ${list.name}` : tr('Listas')}</h1>
      </header>
      {view.lists.length > 1 && (
        <nav class="l-tabs" aria-label={tr('Listas')}>
          {view.lists.map((l) => {
            const n = l.items.filter((i) => !i.done).length;
            return (
              <button type="button" key={l.id} class={`l-tab${l.id === id ? ' is-on' : ''}`} aria-current={l.id === id ? 'page' : undefined} onClick={() => p.onOpen(l.id)}>
                {listEmoji(l)} {l.name} {n > 0 && <b>{n}</b>}
              </button>
            );
          })}
        </nav>
      )}
      {list ? <ListBody {...p} list={list} at="bottom" /> : !view.state && <p class="l-empty">{tr('Cargando…')}</p>}
    </main>
  );
}

interface BodyProps {
  client: ListsClient;
  view: ListsView;
  list: ListWithItems;
  /** the page's requests, for the meals */
  call: ListsCall;
  base: string;
  tr: Tr;
  lang: Lang;
  /** where the add box is: over the list (admin) or at the bottom of the phone */
  at: 'top' | 'bottom';
}

export function ListBody({ client, view, list, call, base, tr, lang, at }: BodyProps) {
  const [edit, setEdit] = useState('');
  const [meals, setMeals] = useState(false);
  const [note, setNote] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = (s: string) => {
    setNote(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(''), 4500);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const shopping = list.kind === 'shopping';
  const push = (op: ListOp) => {
    const r = client.push(op);
    if (r.error === 'todo_full') say(tr('La lista está llena. Quita las marcadas.'));
    return r;
  };
  const add = (text: string) => {
    for (const part of splitItems(text, shopping)) {
      const r = push({ op: 'add', list: list.id, text: part });
      if (r.error) return false;
      if (r.merged) {
        const it = client.view().lists.find((l) => l.id === list.id)?.items.find((i) => i.id === r.item);
        const qty = it ? qtyLabel(it, lang) : '';
        if (it) say(qty ? tr('{item}: ahora {qty}', { item: it.text, qty }) : tr('Ya estaba en la lista: {item}', { item: it.text }));
      }
    }
    return true;
  };
  const tick = (it: ListItem) => {
    push({ op: 'done', item: it.id, done: !it.done });
    try {
      (navigator as Navigator & { vibrate?: (ms: number) => boolean }).vibrate?.(12);
    } catch {
      /* ignore */
    }
  };
  const open = list.items.filter((i) => !i.done);
  const done = list.items.filter((i) => i.done);
  const editing = edit ? list.items.find((i) => i.id === edit) : undefined;
  const row = (it: ListItem, move?: RowMove) => <Row key={it.id} it={it} lang={lang} tr={tr} onTick={() => tick(it)} onEdit={() => setEdit(it.id)} move={move} />;
  const refused = view.refused && tr(view.refused === 'todo_full' ? 'La lista está llena. Quita las marcadas.' : 'No se pudo guardar un cambio.');
  const box = <AddBox key={list.id} list={list} tr={tr} onAdd={add} onMeals={shopping && view.state?.meals ? () => setMeals(true) : undefined} note={refused || note} view={view} />;
  return (
    <div class={`l-root l-body is-${at}${shopping ? ' is-shop' : ''}`}>
      {at === 'top' && box}
      <div class="l-list">
        {!open.length && <p class="l-empty">{shopping ? tr('No hay nada que comprar') : tr('Nada pendiente')}</p>}
        {shopping
          ? byAisle(list.items).map((g) => (
              <section key={g.aisle}>
                <h2 class="l-aisle"><span aria-hidden="true">{AISLE_EMOJI[g.aisle]}</span> {aisleName(g.aisle, lang)}</h2>
                <ul class="l-rows">{g.items.map((it) => row(it))}</ul>
              </section>
            ))
          : open.length > 0 && <OpenRows items={open} tr={tr} push={push} row={row} />}
        {done.length > 0 && (
          <section class="l-done">
            <h2 class="l-aisle">
              {tr(shopping ? 'En el carro: {n}' : 'Hechas: {n}', { n: done.length })}
              <button type="button" class="l-text" onClick={() => push({ op: 'clear', list: list.id, ids: done.map((i) => i.id) })}>{tr('Quitar las marcadas')}</button>
            </h2>
            <ul class="l-rows">{done.map((it) => row(it))}</ul>
          </section>
        )}
      </div>
      {at === 'bottom' && box}
      {editing && <ItemSheet key={editing.id} it={editing} list={list} tr={tr} lang={lang} push={push} onClose={() => setEdit('')} />}
      {meals && view.state && <MealsSheet state={view.state} lists={view.lists} listId={list.id} call={call} base={base} tr={tr} lang={lang} onState={(s) => client.take(s)} onClose={() => setMeals(false)} onDone={say} />}
    </div>
  );
}

interface RowMove {
  held: boolean;
  shift: string | undefined;
  onDown: (e: PointerEvent) => void;
  onKey: (e: KeyboardEvent) => void;
}

/** What is still to be done, in the household's order: a row moves by its handle, or with the arrow keys on it. */
function OpenRows({ items, tr, push, row }: { items: ListItem[]; tr: Tr; push: (op: ListOp) => unknown; row: (it: ListItem, move?: RowMove) => ComponentChildren }) {
  const ref = useRef<HTMLUListElement>(null);
  const [said, say] = useState('');
  /** the row whose handle had the focus before it moved */
  const back = useRef('');
  const move = (from: number, to: number, ids: string[]) => {
    const it = items.find((i) => i.id === ids[from]);
    if (!it || to < 0 || to >= ids.length) return;
    // somebody else may have ticked or taken away the one that goes after it
    const next = ids.filter((id) => id !== it.id).slice(to).find((id) => items.some((i) => i.id === id));
    push({ op: 'move', item: it.id, before: next ?? null });
    say(tr('{item}: posición {n} de {total}', { item: it.text, n: to + 1, total: ids.length }));
  };
  const { held, onDown, shift } = useDragRows(ref, move);
  const ids = items.map((i) => i.id);
  useLayoutEffect(() => {
    if (!back.current) return;
    const li = ref.current?.querySelector<HTMLElement>(`[data-row="${back.current}"]`);
    back.current = '';
    li?.querySelector<HTMLElement>('.l-grip')?.focus({ preventScroll: true });
    li?.scrollIntoView({ block: 'nearest' });
  }, [ids.join()]);
  return (
    <>
      <ul class={`l-rows${held ? ' is-dragging' : ''}`} ref={ref}>
        {items.map((it, i) =>
          row(it, items.length < 2 ? undefined : {
            held: held === it.id,
            shift: shift(it.id),
            onDown: (e) => onDown(e, it.id),
            onKey: (e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
              e.preventDefault();
              if (to < 0 || to >= items.length) return;
              back.current = it.id;
              move(i, to, ids);
            },
          })
        )}
      </ul>
      <div class="l-said" aria-live="polite">{said}</div>
    </>
  );
}

function Row({ it, lang, tr, onTick, onEdit, move }: { it: ListItem; lang: Lang; tr: Tr; onTick: () => void; onEdit: () => void; move?: RowMove }) {
  const qty = qtyLabel(it, lang);
  return (
    <li class={`l-row${it.done ? ' is-done' : ''}${move?.held ? ' is-held' : ''}`} data-row={it.id} style={{ transform: move?.shift }}>
      <button type="button" class="l-tick" role="checkbox" aria-checked={it.done} onClick={onTick}>
        <span class="l-check" aria-hidden="true">{it.done && CHECK}</span>
        <span class="l-name">{it.text}</span>
        {qty && <span class="l-qty">{qty}</span>}
      </button>
      {move && (
        <button type="button" class="l-icon l-grip" aria-label={tr('Mover {item}', { item: it.text })} title={tr('Arrastra para mover, o usa las flechas')} onPointerDown={move.onDown} onKeyDown={move.onKey}>{GRIP}</button>
      )}
      <button type="button" class="l-icon" aria-label={tr('Editar {item}', { item: it.text })} onClick={onEdit}>{DOTS}</button>
    </li>
  );
}

function AddBox({ list, tr, onAdd, onMeals, note, view }: { list: ListWithItems; tr: Tr; onAdd: (text: string) => boolean; onMeals?: () => void; note: string; view: ListsView }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const shopping = list.kind === 'shopping';
  // what matches the last thing being typed; with nothing typed, what is bought most
  const last = splitItems(text, shopping).pop() ?? '';
  const typed = last ? itemKey(parseItem(last).text) : '';
  const offers = (list.suggest ?? []).filter((s) => !typed || itemKey(s).split(' ').some((w) => w.startsWith(typed)) || itemKey(s).startsWith(typed)).slice(0, 20);
  const add = (e: Event) => {
    e.preventDefault();
    if (text.trim() && onAdd(text)) setText('');
    input.current?.focus();
  };
  const offer = (s: string) => {
    // "2 lec" and a tap on Leche: two of them
    const q = typed ? parseItem(last.replace(/^(\S+\s+)\S.*$/, `$1${s}`)) : null;
    if (onAdd(q?.qty && q.text === s ? `${last.split(/\s+/)[0]} ${s}` : s)) setText('');
    chips.current?.scrollTo({ left: 0 });
  };
  return (
    <div class="l-add">
      {(view.offline || note) && (
        <p class={`l-note${view.offline && !note ? ' is-off' : ''}`} role="status">
          {note || tr('Sin conexión. Los cambios se envían al volver.')}
          {!note && view.pending > 0 && ` ${tr('Por enviar: {n}', { n: view.pending })}`}
        </p>
      )}
      {(offers.length > 0 || onMeals) && (
        <div class="l-chips" ref={chips}>
          {onMeals && !typed && (
            <button type="button" class="l-chip is-meals" onClick={onMeals}>🍲 {tr('Añadir ingredientes a la compra')}</button>
          )}
          {offers.map((s) => (
            <button type="button" key={s} class="l-chip" onPointerDown={(e) => document.activeElement === input.current && e.preventDefault()} onClick={() => offer(s)}>{s}</button>
          ))}
        </div>
      )}
      <form class="l-form" onSubmit={add}>
        <input
          ref={input} class="l-input" value={text} maxLength={400} enterkeyhint="send" autoComplete="off" autoCapitalize="sentences"
          placeholder={shopping ? tr('Añadir a la lista') : tr('Nueva tarea')} aria-label={shopping ? tr('Añadir a la lista') : tr('Nueva tarea')}
          onInput={(e) => setText(e.currentTarget.value)}
          onPaste={(e) => {
            // a pasted list: one item per line
            const v = e.clipboardData?.getData('text') ?? '';
            if (!/\n/.test(v.trim())) return;
            e.preventDefault();
            onAdd(v);
          }}
        />
        <button type="submit" class="l-plus" aria-label={tr('Añadir')} disabled={!text.trim()}>{PLUS}</button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------- sheets

function Sheet({ title, tr, onClose, children, foot }: { title: string; tr: Tr; onClose: () => void; children: ComponentChildren; foot?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('keydown', key, true);
    const had = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key, true);
      document.body.style.overflow = had;
      before?.focus?.();
    };
  }, []);
  return (
    <div class="l-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="l-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header class="l-sheet-h">
          <h2>{title}</h2>
          <button type="button" class="l-icon" aria-label={tr('Cerrar')} onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
          </button>
        </header>
        <div class="l-sheet-b">{children}</div>
        {foot && <footer class="l-sheet-f">{foot}</footer>}
      </div>
    </div>
  );
}

const STEP: Record<string, number> = { g: 100, ml: 100, kg: 0.5, l: 0.5 };

function ItemSheet({ it, list, tr, lang, push, onClose }: { it: ListItem; list: ListWithItems; tr: Tr; lang: Lang; push: (op: ListOp) => unknown; onClose: () => void }) {
  const shopping = list.kind === 'shopping';
  const [text, setText] = useState(it.text);
  const [qty, setQty] = useState(it.qty ?? 1);
  const [unit, setUnit] = useState(it.unit ?? '');
  const [aisle, setAisle] = useState<AisleId | undefined>(it.aisle);
  const step = STEP[unit] ?? 1;
  const num = lang === 'en' ? String(qty) : String(qty).replace('.', ',');
  const save = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    const op: ListOp = { op: 'edit', item: it.id };
    if (text.trim() !== it.text) op.text = text.trim();
    if (shopping && (qty !== (it.qty ?? 1) || unit !== (it.unit ?? ''))) Object.assign(op, { qty, unit });
    if (shopping && aisle !== it.aisle) op.aisle = aisle;
    if (Object.keys(op).length > 2) push(op);
    onClose();
  };
  return (
    <Sheet
      title={it.text} tr={tr} onClose={onClose}
      foot={
        <>
          <button type="button" class="l-btn is-bad" onClick={() => { push({ op: 'remove', item: it.id }); onClose(); }}>{tr('Quitar de la lista')}</button>
          <button type="submit" form="l-item" class="l-btn is-main" disabled={!text.trim()}>{tr('Guardar')}</button>
        </>
      }
    >
      <form id="l-item" onSubmit={save} class="l-fields">
        <label class="l-field">
          <span>{tr('Texto')}</span>
          <input class="l-input" value={text} maxLength={200} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
        {shopping && (
          <div class="l-field">
            <span>{tr('Cantidad')}</span>
            <div class="l-stepper">
              <button type="button" class="l-btn" aria-label={tr('Menos')} disabled={qty <= step} onClick={() => setQty(Math.round((qty - step) * 1000) / 1000)}>−</button>
              <input class="l-input" inputMode="decimal" aria-label={tr('Cantidad')} value={num} onChange={(e) => {
                const n = Number(e.currentTarget.value.replace(',', '.'));
                if (n > 0 && n <= 9999) setQty(Math.round(n * 1000) / 1000);
                else e.currentTarget.value = num;
              }} />
              <button type="button" class="l-btn" aria-label={tr('Más')} onClick={() => setQty(Math.min(9999, Math.round((qty + step) * 1000) / 1000))}>+</button>
              <select class="l-input" aria-label={tr('Unidad')} value={unit} onChange={(e) => {
                const u = e.currentTarget.value;
                setUnit(u);
                // from 2 of something to grams: a number that makes sense
                if (!it.unit && u && qty === (it.qty ?? 1)) setQty(u === 'g' || u === 'ml' ? 500 : 1);
              }}>
                <option value="">{tr('uds.')}</option>
                {['g', 'kg', 'ml', 'cl', 'dl', 'l'].map((u) => <option value={u}>{u}</option>)}
              </select>
            </div>
          </div>
        )}
        {shopping && (
          <div class="l-field">
            <span>{tr('Pasillo')} <small>{tr('Se recuerda para la próxima vez.')}</small></span>
            <div class="l-aisles" role="radiogroup" aria-label={tr('Pasillo')}>
              {AISLES.map((a) => (
                <button type="button" role="radio" aria-checked={aisle === a} class={`l-chip${aisle === a ? ' is-on' : ''}`} onClick={() => setAisle(a)}>
                  {AISLE_EMOJI[a]} {aisleName(a, lang)}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Sheet>
  );
}

const SLOT: Record<MealSlot, [string, string]> = { breakfast: ['Desayuno', '🥣'], lunch: ['Comida', '🍽️'], snack: ['Merienda', '🍎'], dinner: ['Cena', '🍲'] };
type Pick = { text: string; qty?: number; unit?: string; have: boolean; on: boolean };

/**
 * The ingredients of the days chosen on a shopping list. First the days, then what each meal needs: everything ticked but
 * what the list already has. A meal added before starts unticked, and adding it again is asked for.
 */
export function MealsSheet({ state, lists, listId, call, base, tr, lang, days, onState, onClose, onDone }: {
  state: ListsState; lists: ListWithItems[]; listId?: string; call: ListsCall; base: string; tr: Tr; lang: Lang;
  /** the days chosen to start with (the admin's week); else today and tomorrow */
  days?: string[];
  onState: (s: ListsState) => void; onClose: () => void; onDone: (text: string) => void;
}) {
  const shops = lists.filter((l) => l.kind === 'shopping');
  const [to, setTo] = useState(shops.find((l) => l.id === listId)?.id ?? shops[0]?.id ?? '');
  const [all, setAll] = useState<MealChoice[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [found, setFound] = useState<(MealIngredients & { picks: Pick[] })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [twice, setTwice] = useState<string[] | null>(null);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);
  const failed = () => live.current && setErr(tr('No se pudo hacer. Inténtalo otra vez.'));
  useEffect(() => {
    call<{ meals: MealChoice[] }>('GET', `${base}/meals`).then((r) => {
      if (!live.current) return;
      setAll(r.meals);
      const dates = [...new Set(r.meals.map((m) => m.date))];
      const start = days?.filter((d) => dates.includes(d)) ?? [];
      setChosen(new Set(start.length ? start : dates.slice(0, 2)));
    }, failed);
  }, []);
  const today = useMemo(() => all?.[0]?.date, [all]);
  const byDay = useMemo(() => {
    const out = new Map<string, MealChoice[]>();
    for (const m of all ?? []) out.set(m.date, [...(out.get(m.date) ?? []), m]);
    return [...out];
  }, [all]);
  const dayName = (d: string) => {
    const s = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const look = async () => {
    setBusy(true);
    setErr('');
    try {
      const keys = (all ?? []).filter((m) => chosen.has(m.date)).map((m) => m.key);
      const r = await call<{ meals: MealIngredients[] }>('POST', `${base}/meals/items`, { list: to, meals: keys });
      if (live.current) setFound(r.meals.map((m) => ({ ...m, picks: m.items.map((i) => ({ ...i, on: !i.have && !m.added })) })));
    } catch {
      failed();
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const n = found?.reduce((s, m) => s + m.picks.filter((x) => x.on).length, 0) ?? 0;
  const name = shops.find((l) => l.id === to)?.name ?? '';
  const send = async (again: boolean) => {
    setBusy(true);
    setErr('');
    try {
      const meals = (found ?? []).map((m) => ({ key: m.key, items: m.picks.filter((x) => x.on).map(({ text, qty, unit }) => ({ text, qty, unit })) })).filter((m) => m.items.length);
      const r = await call<{ n: number; full?: boolean; state: ListsState }>('POST', `${base}/meals/add`, { list: to, meals, again });
      onState(r.state);
      onDone(r.full ? tr('La lista está llena. Quita las marcadas.') : tr('Añadidos a {list}: {n}', { list: name, n: r.n }));
      onClose();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (!live.current) return;
      if (code === 'already_added') setTwice((found ?? []).filter((m) => m.added && m.picks.some((x) => x.on)).map((m) => m.text));
      else if (code === 'todo_full') setErr(tr('La lista está llena. Quita las marcadas.'));
      else failed();
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const change = (key: string, fn: (p: Pick[]) => Pick[]) => setFound((f) => f && f.map((m) => (m.key === key ? { ...m, picks: fn(m.picks) } : m)));
  const title = tr('Añadir ingredientes a la compra');
  if (!shops.length) return <Sheet title={title} tr={tr} onClose={onClose}><p class="l-empty">{tr('Primero crea una lista de la compra en la sección Tareas del panel.')}</p></Sheet>;
  if (twice) {
    return (
      <Sheet
        title={title} tr={tr} onClose={onClose}
        foot={
          <>
            <button type="button" class="l-btn" onClick={() => setTwice(null)}>{tr('Volver')}</button>
            <button type="button" class="l-btn is-main" disabled={busy} onClick={() => void send(true)}>{tr('Añadir otra vez')}</button>
          </>
        }
      >
        <p class="l-ask">{tr('Los ingredientes de {meals} ya se añadieron. ¿Añadirlos otra vez?', { meals: twice.join(', ') })}</p>
      </Sheet>
    );
  }
  if (found) {
    return (
      <Sheet
        title={title} tr={tr} onClose={onClose}
        foot={
          <>
            <button type="button" class="l-btn" onClick={() => setFound(null)}>{tr('Volver')}</button>
            <button type="button" class="l-btn is-main" disabled={busy || !n} onClick={() => void send(false)}>{tr('Añadir a {list}: {n}', { list: name, n })}</button>
          </>
        }
      >
        {err && <p class="l-note is-off" role="alert">{err}</p>}
        {found.map((m) => <MealBlock key={m.key} m={m} tr={tr} lang={lang} when={`${SLOT[m.slot][1]} ${m.date === today ? tr('Hoy') : dayName(m.date)} · ${tr(SLOT[m.slot][0])}`} change={(fn) => change(m.key, fn)} />)}
      </Sheet>
    );
  }
  return (
    <Sheet
      title={title} tr={tr} onClose={onClose}
      foot={
        <button type="button" class="l-btn is-main" disabled={busy || !chosen.size || !all?.length} onClick={() => void look()}>
          {busy ? tr('Buscando los ingredientes…') : tr('Ver ingredientes')}
        </button>
      }
    >
      {err && <p class="l-note is-off" role="alert">{err}</p>}
      {!all && !err && <p class="l-empty">{tr('Cargando…')}</p>}
      {all && !all.length && <p class="l-empty">{tr('No hay menú para los próximos días.')}</p>}
      {shops.length > 1 && (
        <div class="l-field">
          <span>{tr('¿En qué lista?')}</span>
          <div class="l-aisles">
            {shops.map((l) => <button type="button" class={`l-chip${to === l.id ? ' is-on' : ''}`} aria-pressed={to === l.id} onClick={() => setTo(l.id)}>{listEmoji(l)} {l.name}</button>)}
          </div>
        </div>
      )}
      {byDay.length > 0 && (
        <div class="l-field">
          <span>{tr('¿De qué días?')}</span>
          <ul class="l-days">
            {byDay.map(([d, meals]) => {
              const on = chosen.has(d);
              return (
                <li key={d}>
                  <button type="button" class={`l-day${on ? ' is-on' : ''}`} role="checkbox" aria-checked={on} onClick={() => setChosen((c) => {
                    const next = new Set(c);
                    if (on) next.delete(d);
                    else next.add(d);
                    return next;
                  })}>
                    <span class="l-check" aria-hidden="true">{on && CHECK}</span>
                    <span class="l-day-t">
                      <b>{dayName(d)}</b>
                      <small>{meals.map((m) => m.text).join(' · ')}</small>
                      {meals.every((m) => m.added) && <em>{tr('Ya añadido')}</em>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

function MealBlock({ m, tr, lang, when, change }: { m: MealIngredients & { picks: Pick[] }; tr: Tr; lang: Lang; when: string; change: (fn: (p: Pick[]) => Pick[]) => void }) {
  const [text, setText] = useState('');
  const add = (e: Event) => {
    e.preventDefault();
    const more = splitItems(text, true).map((x) => ({ ...parseItem(x), have: false, on: true }));
    if (!more.length) return;
    change((p) => [...p, ...more]);
    setText('');
  };
  return (
    <section class="l-meal">
      <small class="l-meal-w">{when}</small>
      <h3>{m.text} {m.added && <em>{tr('Ya añadido')}</em>}</h3>
      {m.error && <p class="l-hint">{tr('Mealie no responde. Escribe lo que haga falta.')}</p>}
      {m.own && <p class="l-hint">{tr('Escribe qué lleva y se recordará para otra vez.')}</p>}
      <ul class="l-rows">
        {m.picks.map((x, i) => (
          <li class={`l-row${x.on ? ' is-picked' : ' is-left'}`}>
            <button type="button" class="l-tick" role="checkbox" aria-checked={x.on} onClick={() => change((p) => p.map((y, j) => (j === i ? { ...y, on: !y.on } : y)))}>
              <span class="l-check" aria-hidden="true">{x.on && CHECK}</span>
              <span class="l-name">{x.text}{x.have && <small> {tr('ya en la lista')}</small>}</span>
              {qtyLabel(x, lang) && <span class="l-qty">{qtyLabel(x, lang)}</span>}
            </button>
          </li>
        ))}
      </ul>
      <form class="l-form is-small" onSubmit={add}>
        <input class="l-input" value={text} maxLength={300} placeholder={tr('Otro ingrediente')} aria-label={tr('Otro ingrediente')} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="submit" class="l-plus" aria-label={tr('Añadir')} disabled={!text.trim()}>{PLUS}</button>
      </form>
    </section>
  );
}

/** This page put the list in the history itself, so leaving it is going back. */
let pushed = false;

/** Which list the address says (#/list/<id>), so the phone's back button leaves the list. */
export function useListRoute(): [string, (id: string) => void] {
  const read = () => decodeURIComponent(/^#\/list\/([^/]+)$/.exec(location.hash)?.[1] ?? '');
  const [id, setId] = useState(read);
  useEffect(() => {
    const on = () => setId(read());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const go = (next: string) => {
    if (next && id) {
      // from one list to another: the back button still goes to the page before
      history.replaceState(null, '', `#/list/${encodeURIComponent(next)}`);
      setId(next);
    } else if (next) {
      pushed = true;
      location.hash = `#/list/${encodeURIComponent(next)}`;
    } else if (pushed) {
      pushed = false;
      history.back();
    } else {
      history.replaceState(null, '', location.pathname);
      setId('');
    }
    window.scrollTo(0, 0);
  };
  return [id, go];
}
