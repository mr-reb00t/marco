// The admin's navigation: the menu (side column, a drawer on narrow windows), the tabs of a group and the phone's
// bottom bar. What there is to show comes from navFilter.ts navGroups() and, in the household's order, from menu.ts.
import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import type { AppConfig, MenuEntry } from '../../shared/types';
import { t } from '../i18n';
import { groupErrors, menuBlocks, type EntryRow, type GroupRow, type MenuRow, type OpenRow } from '../menu';
import { pageHref, pageOff, type NavGroupView } from '../navFilter';
import { Icon, type IconName } from './icons';

/** Validation errors per page id. */
export type NavErrors = Record<string, number>;

const ErrorCount = ({ n }: { n: number }) =>
  n > 0 ? (
    <span class="nav__err">
      <span aria-hidden="true">{n}</span>
      <span class="sr-only">{t('{n} errores', { n })}</span>
    </span>
  ) : null;
const OffNote = () => <span class="sr-only"> ({t('Desactivado')})</span>;

/** The icon of a row of the menu: one of the admin's or an emoji. */
export const RowIcon = ({ icon, emoji, size }: { icon: IconName; emoji?: string; size: number }) =>
  emoji ? (
    <span class="nav__emoji" style={{ width: `${size}px`, fontSize: `${size - 1}px` }} aria-hidden="true">
      {emoji}
    </span>
  ) : (
    <Icon name={icon} size={size} />
  );

type OnAction = (item: MenuEntry & { kind: 'action' }) => void;

/** An own entry, in the menu or in the bar: a link, or a button when it does something here. */
function Entry({ row, here, cls, onOpen, onAction, children }: { row: EntryRow; here: boolean; cls: string; onOpen?: (e: MouseEvent, row: EntryRow) => void; onAction: OnAction; children: ComponentChildren }) {
  const { item } = row;
  if (item.kind === 'action' && !row.outside)
    return (
      <button
        type="button"
        class={cls}
        onClick={(e) => {
          onOpen?.(e, row);
          onAction(item);
        }}
      >
        {children}
      </button>
    );
  return (
    <a
      class={`${cls} ${here ? 'is-active' : ''}`}
      href={row.href}
      aria-disabled={row.href ? undefined : 'true'}
      aria-current={here ? 'page' : undefined}
      title={row.outside ? t('Se abre en otra pestaña') : undefined}
      {...(row.outside ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      onClick={(e) => onOpen?.(e, row)}
    >
      {children}
    </a>
  );
}

export function SideNav({ rows, marked, route, errors, screen, onOpen, onAction }: {
  rows: MenuRow[];
  /** the row of the page that is open (menu.ts markedRow) */
  marked: string;
  route: string;
  errors: NavErrors;
  /** the selected screen, named under "Esta pantalla"; `slug` goes in the address when there are several */
  screen: { name: string; accent: string; slug: string };
  onOpen: (e: MouseEvent, row: OpenRow) => void;
  onAction: OnAction;
}) {
  const id = useId();
  const nav = useRef<HTMLElement>(null);
  // a menu taller than the window: the row of the open page is always in sight
  useLayoutEffect(() => {
    const el = nav.current;
    const row = el?.querySelector<HTMLElement>('.is-active');
    if (!el || !row) return;
    const box = el.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (r.top < box.top) el.scrollTop -= box.top - r.top + 8;
    else if (r.bottom > box.bottom) el.scrollTop += r.bottom - box.bottom + 8;
  }, [marked]);
  const groupItem = (r: GroupRow) => {
    const g = r.group;
    const here = r.id === marked;
    return (
      <a
        key={r.id}
        href={pageHref(g.pages[0], screen.slug)}
        class={`nav__item ${here ? 'is-active' : ''} ${g.off ? 'is-off' : ''}`}
        aria-current={here ? (g.pages[0].id === route ? 'page' : 'true') : undefined}
        title={g.off ? t('Desactivado') : undefined}
        onClick={(e) => onOpen(e, r)}
      >
        <Icon name={g.icon} size={18} />
        <span class="nav__label">
          {r.label}
          {g.id === 'screen' && (
            <span class="nav__screen">
              <span class="nav__swatch" style={{ background: screen.accent }} />
              <span>{screen.name}</span>
            </span>
          )}
          {g.off && <OffNote />}
        </span>
        <ErrorCount n={groupErrors(g, errors)} />
        {r.hidden && (
          <span class="nav__aside" title={t('Oculto en el menú')}>
            <Icon name="eyeOff" size={14} />
            <span class="sr-only">{t('Oculto en el menú')}</span>
          </span>
        )}
      </a>
    );
  };
  const entryItem = (r: EntryRow) => (
    <Entry key={r.id} row={r} here={r.id === marked} cls="nav__item" onOpen={onOpen} onAction={onAction}>
      <RowIcon icon={r.icon} emoji={r.emoji} size={18} />
      <span class="nav__label">{r.label}</span>
      {r.outside && (
        <span class="nav__aside">
          <Icon name="external" size={13} />
        </span>
      )}
    </Entry>
  );
  return (
    <nav class="nav" ref={nav} aria-label={t('Menú')}>
      {menuBlocks(rows, marked, errors).map(({ heading, rows: list }) => (
        <div class="nav__group" key={heading?.id ?? ''} role={heading ? 'group' : undefined} aria-labelledby={heading ? `${id}-${heading.id}` : undefined}>
          {heading && (
            <div class="nav__title" id={`${id}-${heading.id}`}>
              {heading.label}
            </div>
          )}
          {list.map((r) => (r.kind === 'group' ? groupItem(r) : entryItem(r)))}
        </div>
      ))}
    </nav>
  );
}

/** The pages of a group as tabs. They are links (each page has its address), so they work with Tab and Enter. */
export function NavTabs({ group, route, errors, view, online, slug }: {
  group: NavGroupView;
  route: string;
  errors: NavErrors;
  view: AppConfig;
  /** devices connected now (null = not known yet) */
  online: number | null;
  /** the selected screen's, for the address ('' with a single screen) */
  slug: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // a long row scrolls sideways: fade the edge that hides something and keep the open tab in sight
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const edges = () => {
      el.classList.toggle('has-left', el.scrollLeft > 4);
      el.classList.toggle('has-right', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    const tab = el.querySelector<HTMLElement>('[aria-current]');
    if (tab) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
    edges();
    el.addEventListener('scroll', edges, { passive: true });
    const ro = new ResizeObserver(edges);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', edges);
      ro.disconnect();
    };
  }, [group.id, route]);
  if (group.pages.length < 2) return null;
  return (
    <nav class="tabs" aria-label={t(group.label)}>
      <div class="tabs__row" ref={ref}>
        {group.pages.map((p) => {
          const off = pageOff(p, view);
          return (
            <a
              key={p.id}
              href={pageHref(p, slug)}
              class={`tabs__tab ${p.id === route ? 'is-active' : ''} ${off ? 'is-off' : ''}`}
              aria-current={p.id === route ? 'page' : undefined}
              title={off ? t('Desactivado') : undefined}
            >
              <Icon name={p.icon} size={16} />
              <span>
                {t(p.tab ?? p.label)}
                {off && <OffNote />}
              </span>
              {p.id === 'displays' && !!online && !errors[p.id] && (
                <span class="nav__count" title={t('{n} conectadas', { n: online })}>
                  {online}
                </span>
              )}
              <ErrorCount n={errors[p.id] ?? 0} />
            </a>
          );
        })}
      </div>
    </nav>
  );
}

/** Phones: three shortcuts (menu.ts barRows) and "Más", which opens the whole menu. */
export function BottomBar({ picks, marked, route, slug, menuOpen, onMenu, onOpen, onAction }: {
  picks: OpenRow[];
  /** the one of them that is open */
  marked: string;
  route: string;
  slug: string;
  menuOpen: boolean;
  onMenu: () => void;
  onOpen: (e: MouseEvent, row: OpenRow) => void;
  onAction: OnAction;
}) {
  return (
    <nav class="bottombar" aria-label={t('Accesos directos')} inert={menuOpen}>
      {picks.map((r) => {
        const here = r.id === marked;
        const face = (
          <>
            <RowIcon icon={r.icon} emoji={r.kind === 'entry' ? r.emoji : undefined} size={22} />
            <span>{r.label}</span>
          </>
        );
        if (r.kind === 'entry')
          return (
            <Entry key={r.id} row={r} here={here} cls="bottombar__item" onOpen={onOpen} onAction={onAction}>
              {face}
            </Entry>
          );
        const first = r.group.pages[0];
        return (
          <a key={r.id} href={pageHref(first, slug)} class={`bottombar__item ${here ? 'is-active' : ''}`} aria-current={here ? (first.id === route ? 'page' : 'true') : undefined} onClick={(e) => onOpen(e, r)}>
            {face}
          </a>
        );
      })}
      <button type="button" class={`bottombar__item ${marked ? '' : 'is-active'}`} aria-expanded={menuOpen} aria-controls="side-menu" onClick={onMenu}>
        <Icon name="menu" size={22} />
        <span>{t('Más')}</span>
      </button>
    </nav>
  );
}

/** The menu as a drawer: focus goes in when it opens and back to its button when it closes; Escape closes it. */
export function useDrawer(open: boolean, close: () => void) {
  // before the browser paints: the bar's button is inert by then, and an inert button loses the focus to go back to
  useLayoutEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null;
    const menu = document.getElementById('side-menu');
    (menu?.querySelector<HTMLElement>('.nav__item.is-active') ?? menu?.querySelector<HTMLElement>('.nav__item'))?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // the language menu inside it closes first
      if (e.key === 'Escape' && !e.defaultPrevented && !menu?.querySelector('[role="menu"]')) close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // (after the render that makes the page usable again)
      requestAnimationFrame(() => {
        if (menu?.contains(document.activeElement) || document.activeElement === document.body) from?.focus({ preventScroll: true });
      });
    };
  }, [open]);
}
