// The admin's navigation: the menu (side column, a drawer on narrow windows), the tabs of a group and the phone's
// bottom bar. What there is to show comes from navFilter.ts navGroups().
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { AppConfig } from '../../shared/types';
import { t } from '../i18n';
import { pageHref, pageOff, type NavGroupView } from '../navFilter';
import { Icon } from './icons';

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

export function SideNav({ groups, route, errors, screen, onNavigate }: {
  groups: NavGroupView[];
  route: string;
  errors: NavErrors;
  /** the selected screen, named under "Esta pantalla"; `slug` goes in the address when there are several */
  screen: { name: string; accent: string; slug: string };
  onNavigate: () => void;
}) {
  const item = (g: NavGroupView) => {
    const here = g.pages.some((p) => p.id === route);
    return (
      <a
        key={g.id}
        href={pageHref(g.pages[0], screen.slug)}
        class={`nav__item ${here ? 'is-active' : ''} ${g.off ? 'is-off' : ''}`}
        aria-current={here ? (g.pages[0].id === route ? 'page' : 'true') : undefined}
        title={g.off ? t('Desactivado') : undefined}
        onClick={onNavigate}
      >
        <Icon name={g.icon} size={18} />
        <span class="nav__label">
          {t(g.label)}
          {g.id === 'screen' && (
            <span class="nav__screen">
              <span class="nav__swatch" style={{ background: screen.accent }} />
              <span>{screen.name}</span>
            </span>
          )}
          {g.off && <OffNote />}
        </span>
        <ErrorCount n={g.pages.reduce((n, p) => n + (errors[p.id] ?? 0), 0)} />
      </a>
    );
  };
  const own = groups.filter((g) => g.id === 'home' || g.id === 'screen');
  const house = groups.filter((g) => !own.includes(g));
  return (
    <nav class="nav" aria-label={t('Menú')}>
      <div class="nav__group">{own.map(item)}</div>
      <div class="nav__group" role="group" aria-labelledby="nav-house">
        <div class="nav__title" id="nav-house">{t('Toda la casa')}</div>
        {house.map(item)}
      </div>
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

const BAR = ['home', 'alerts', 'family'];

/** Phones: the pages used most and "Más", which opens the whole menu. */
export function BottomBar({ groups, route, menuOpen, onMenu }: { groups: NavGroupView[]; route: string; menuOpen: boolean; onMenu: () => void }) {
  const picks = groups.filter((g) => BAR.includes(g.id)).sort((a, b) => BAR.indexOf(a.id) - BAR.indexOf(b.id));
  const here = picks.find((g) => g.pages.some((p) => p.id === route));
  return (
    <nav class="bottombar" aria-label={t('Accesos directos')} inert={menuOpen}>
      {picks.map((g) => (
        <a key={g.id} href={`#/${g.pages[0].id}`} class={`bottombar__item ${g === here ? 'is-active' : ''}`} aria-current={g === here ? (g.pages[0].id === route ? 'page' : 'true') : undefined}>
          <Icon name={g.icon} size={22} />
          <span>{t(g.label)}</span>
        </a>
      ))}
      <button type="button" class={`bottombar__item ${here ? '' : 'is-active'}`} aria-expanded={menuOpen} aria-controls="side-menu" onClick={onMenu}>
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
    (menu?.querySelector<HTMLElement>('.nav__item.is-active') ?? menu?.querySelector<HTMLElement>('a'))?.focus({ preventScroll: true });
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
