// Sistema > Menú: the order of the side menu, what is hidden, the household's own headings and entries, and the three
// shortcuts of the phone's bar. Every change is saved at once (useMenu.ts); the side menu itself follows it, and on a
// narrow window, where it is closed, a copy under the list does.
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { defaultMenu, MAX_MENU_ENTRIES, MAX_MENU_HEADINGS } from '../../../server/core/menuCore.js';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { RowIcon, SideNav } from '../components/NavMenu';
import { Button, Card, Field, Grid, PageHeader, ReorderButtons, Select } from '../components/ui';
import { t } from '../i18n';
import { barRows, currentSlug, dropItem, hideRow, markedRow, moveRow, ownEntries, ownHeadings, putItem, setBar, type MenuRow } from '../menu';
import { MenuContext, type MenuState } from '../useMenu';
import { MenuEntryDialog, MenuHeadingDialog } from './MenuDialogs';
import type { SectionProps } from './common';

export function MenuSection({ cfg }: SectionProps) {
  const state = useContext(MenuContext)!;
  const { menu, rows, world, edit } = state;
  /** the open dialog: a new entry or heading ('') or the id of the one being changed */
  const [entry, setEntry] = useState<string | null>(null);
  const [heading, setHeading] = useState<string | null>(null);
  const [fresh, setFresh] = useState('');
  const usual = JSON.stringify(menu) === JSON.stringify(defaultMenu());
  const entries = ownEntries(menu);
  const full = entries.length >= MAX_MENU_ENTRIES;
  const headingsFull = ownHeadings(menu).length >= MAX_MENU_HEADINGS;

  const reset = async () => {
    if (entries.length || ownHeadings(menu).length) {
      const ok = await confirmDialog({ title: t('¿Volver al menú de siempre?'), body: t('Se quitan también las entradas y los títulos que has añadido.'), confirm: t('Restablecer'), danger: true });
      if (!ok) return;
    }
    const before = menu;
    if (await edit(defaultMenu)) toast(t('El menú vuelve a ser el de siempre'), 'ok', 8000, { label: t('Deshacer'), run: () => void edit(() => before) });
  };

  const picks = barRows(menu, rows);
  const choices = rows.filter((r) => r.kind === 'group' || (r.kind === 'entry' && !r.gone)).map((r) => ({ value: r.id, label: r.label }));
  return (
    <>
      <PageHeader title={t('Menú')} desc={t('Ordena el menú, oculta lo que no uses y añade lo que más abres. Se ve igual en todos los navegadores.')}>
        <Button variant="ghost" icon="undo" disabled={usual} onClick={reset}>
          {t('Volver al menú de siempre')}
        </Button>
      </PageHeader>
      <Card
        id="menu-list"
        title={t('Orden del menú')}
        icon="menu"
        desc={
          <>
            {t('Arrastra por el asa o usa las flechas. Lo que ocultas se sigue encontrando con la búsqueda.')}
            <span class="menu-ed__live"> {t('El menú de la izquierda cambia al momento.')}</span>
          </>
        }
      >
        <RowList state={state} fresh={fresh} onEdit={(r) => (r.kind === 'heading' ? setHeading(r.id) : setEntry(r.id))} />
        <div class="menu-ed__add">
          <Button icon="plus" disabled={full} onClick={() => setEntry('')}>
            {t('Añadir entrada')}
          </Button>
          <Button variant="ghost" icon="plus" disabled={headingsFull} onClick={() => setHeading('')}>
            {t('Añadir título')}
          </Button>
        </div>
        {full && <p class="muted small">{t('Caben {max} entradas propias. Quita alguna para añadir otra.', { max: MAX_MENU_ENTRIES })}</p>}
        {headingsFull && <p class="muted small">{t('Caben {max} títulos propios. Quita alguno para añadir otro.', { max: MAX_MENU_HEADINGS })}</p>}
      </Card>
      <Card class="menu-ed__copy" title={t('Así queda el menú')} icon="eye">
        <div inert>
          <SideNav
            rows={rows}
            marked={markedRow(rows, { page: 'menu', anchor: '', screenId: world.screenId })}
            route="menu"
            errors={{}}
            screen={{ name: cfg.screen.name, accent: cfg.screen.accent, slug: currentSlug(world) }}
            onOpen={() => {}}
            onAction={() => {}}
          />
        </div>
      </Card>
      <Card id="menu-bar" title={t('En el teléfono')} icon="layout" desc={t('Los tres accesos de la barra de abajo. «Más» abre el menú entero.')}>
        <Grid cols={3}>
          {picks.map((r, i) => (
            <Field key={i} label={t('Acceso {n}', { n: i + 1 })}>
              <Select value={r.id} options={choices} onChange={(id) => void edit((m) => setBar(m, picks.map((p) => p.id), i, id))} />
            </Field>
          ))}
        </Grid>
        <div class="menu-ed__bar" aria-hidden="true">
          {picks.map((r) => (
            <span key={r.id}>
              <RowIcon icon={r.icon} emoji={r.kind === 'entry' ? r.emoji : undefined} size={22} />
              <span>{r.label}</span>
            </span>
          ))}
          <span>
            <Icon name="menu" size={22} />
            <span>{t('Más')}</span>
          </span>
        </div>
      </Card>
      {entry !== null && (
        <MenuEntryDialog
          world={world}
          item={entries.find((e) => e.id === entry)}
          onClose={() => setEntry(null)}
          onSave={(item) => {
            setEntry(null);
            setFresh(item.id);
            void edit((m) => putItem(m, item));
          }}
        />
      )}
      {heading !== null && (
        <MenuHeadingDialog
          item={menu.items.find((it) => it.id === heading)}
          onClose={() => setHeading(null)}
          onSave={(item) => {
            setHeading(null);
            setFresh(item.id);
            void edit((m) => putItem(m, item));
          }}
        />
      )}
    </>
  );
}

interface Drag {
  from: number;
  to: number;
  dy: number;
  /** what the others move to make room */
  step: number;
}

/** The rows. While one is dragged nothing is saved: the others slide out of its way and the order changes on the drop. */
function RowList({ state: { menu, rows, edit }, fresh, onEdit }: { state: MenuState; fresh: string; onEdit: (r: MenuRow) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, say] = useState('');
  const ids = rows.map((r) => r.id);
  /** the button that had the focus before its row moved */
  const back = useRef<{ id: string; what: string } | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return;
    const el = document.activeElement?.closest<HTMLElement>('[data-what]');
    if (el && list.current?.contains(el)) back.current = { id: ids[from], what: el.dataset.what! };
    void edit((m) => moveRow(m, ids, from, to));
    say(t('{card}: posición {n} de {total}', { card: rows[from].label, n: to + 1, total: rows.length }));
  };
  const order = ids.join();
  useLayoutEffect(() => {
    const b = back.current;
    back.current = null;
    if (!b) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-row="${b.id}"]`);
    const at = row?.querySelector<HTMLElement>(`[data-what="${b.what}"]`);
    // the arrow of a row that reached the end is off
    const target = b.what === 'arrows' ? (row?.querySelector<HTMLElement>('.reorder button:focus') ?? row?.querySelector<HTMLElement>('.reorder button:not(:disabled)')) : at;
    target?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  }, [order]);
  // a new row: in sight, with its handle ready for the arrows
  useEffect(() => {
    const row = fresh ? list.current?.querySelector<HTMLElement>(`[data-row="${fresh}"]`) : null;
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.querySelector<HTMLElement>('.home-tile__grip')?.focus({ preventScroll: true });
    row.classList.add('is-flash');
    const id = setTimeout(() => row.classList.remove('is-flash'), 1800);
    return () => clearTimeout(id);
  }, [fresh]);

  const live = useRef(move);
  live.current = move;
  const onDown = (e: PointerEvent, from: number) => {
    if (e.button !== 0 || !list.current) return;
    e.preventDefault();
    const els = [...list.current.querySelectorAll<HTMLElement>('[data-row]')];
    const mids = els.map((el) => el.offsetTop + el.offsetHeight / 2);
    const gap = els.length > 1 ? els[1].offsetTop - els[0].offsetTop - els[0].offsetHeight : 0;
    const step = els[from].offsetHeight + gap;
    const start = e.clientY + window.scrollY;
    let y = e.clientY;
    let to = from;
    let raf = 0;
    const place = () => {
      const dy = y + window.scrollY - start;
      to = mids.filter((m, k) => k !== from && m < mids[from] + dy + (k > from ? step / 2 : -step / 2)).length;
      setDrag({ from, to, dy, step });
    };
    const roll = () => {
      const by = y < 110 ? -9 : y > window.innerHeight - 90 ? 9 : 0;
      if (by) {
        window.scrollBy(0, by);
        place();
      }
      raf = requestAnimationFrame(roll);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      place();
    };
    const end = (drop: boolean) => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      setDrag(null);
      if (drop) live.current(from, to);
    };
    const onUp = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(true);
    const onCancel = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      end(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    raf = requestAnimationFrame(roll);
    place();
  };
  const shift = (i: number): string | undefined => {
    if (!drag) return undefined;
    const { from, to, dy, step } = drag;
    const by = i === from ? dy : i > from && i <= to ? -step : i < from && i >= to ? step : 0;
    return by ? `translateY(${by}px)` : undefined;
  };
  const remove = async (r: MenuRow) => {
    const i = menu.items.findIndex((it) => it.id === r.id);
    const item = menu.items[i];
    const { bar } = menu;
    if (await edit((m) => dropItem(m, r.id))) toast(t('«{name}» ya no está en el menú', { name: r.label }), 'info', 6000, { label: t('Deshacer'), run: () => void edit((m) => ({ ...putItem(m, item, i), bar })) });
  };

  return (
    <>
      <ul class={`menu-ed ${drag ? 'is-dragging' : ''}`} ref={list}>
        {rows.map((r, i) => {
          const own = r.kind === 'entry' || (r.kind === 'heading' && r.own);
          const hidden = r.kind !== 'entry' && r.hidden;
          const gone = r.kind === 'entry' ? r.gone : '';
          const about = gone === 'screen' ? t('Esa pantalla ya no existe') : gone ? t('No disponible en este servidor') : hidden ? t('Oculto en el menú') : r.kind === 'group' ? (r.fixed ? t('Siempre en el menú') : r.group.pages.length > 1 ? r.group.pages.map((p) => t(p.tab ?? p.label)).join(', ') : '') : r.kind === 'entry' ? r.about : '';
          const icon = r.kind === 'group' ? r.icon : r.kind === 'entry' ? r.icon : null;
          return (
            <li key={r.id} data-row={r.id} class={`menu-ed__row menu-ed__row--${r.kind} ${hidden || gone ? 'is-dim' : ''} ${drag?.from === i ? 'is-held' : ''}`} style={{ transform: shift(i) }}>
              <button
                type="button"
                class="home-tile__grip"
                data-what="grip"
                aria-label={t('Mover {card}', { card: r.label })}
                title={t('Arrastra para mover, o usa las flechas')}
                onPointerDown={(e) => onDown(e, i)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  move(i, i + d);
                }}
              >
                <Icon name="grip" size={16} />
              </button>
              {icon && (
                <span class="menu-ed__icon">
                  <RowIcon icon={icon} emoji={r.kind === 'entry' ? r.emoji : undefined} size={18} />
                </span>
              )}
              <span class="menu-ed__text">
                <strong>{r.label}</strong>
                {about && <span class="muted small">{about}</span>}
              </span>
              {gone ? (
                <Button size="sm" onClick={() => void remove(r)} aria-label={t('Quitar {name}', { name: r.label })}>
                  {t('Quitar')}
                </Button>
              ) : own ? (
                <>
                  <button type="button" class="icon-btn" aria-label={t('Editar {name}', { name: r.label })} title={t('Editar')} onClick={() => onEdit(r)}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar {name}', { name: r.label })} title={t('Quitar')} onClick={() => void remove(r)}>
                    <Icon name="trash" size={15} />
                  </button>
                </>
              ) : r.kind === 'group' && r.fixed ? null : (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={hidden ? t('Mostrar {name}', { name: r.label }) : t('Ocultar {name}', { name: r.label })}
                  title={hidden ? t('Mostrar') : t('Ocultar')}
                  onClick={() => void edit((m) => hideRow(m, r.id, !hidden))}
                >
                  <Icon name={hidden ? 'eyeOff' : 'eye'} size={16} />
                </button>
              )}
              <span data-what="arrows">
                <ReorderButtons index={i} count={rows.length} onMove={move} />
              </span>
            </li>
          );
        })}
      </ul>
      <div class="sr-only" aria-live="polite">
        {said}
      </div>
    </>
  );
}
