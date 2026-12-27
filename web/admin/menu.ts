// The side menu as it is shown: what is stored (server/core/menuCore.js) put together with the pages this server has,
// the screens of the house and the texts of the language in use. Plain TypeScript, so the server tests can load it.
import type { Menu, MenuActionId, MenuEntry, MenuItem, StoredConfig } from '../shared/types';
import { DEFAULT_MENU_BAR, HOUSE_HEADING, MENU_ACTIONS, MENU_FIXED, menuUrl, sanitizeMenu } from '../../server/core/menuCore.js';
import type { Caps } from './caps';
import type { IconName } from './components/icons';
import { t } from './i18n';
import { ACTION_FEATURES, allowed, filterSettings, pageHref, type NavGroupView, type NavMeta } from './navFilter';
import { SETTINGS_INDEX } from './searchIndex';
import { outsideHref } from '../shared/base';
import { moveItem } from './util';

/** The actions of the command palette that can be in the menu. */
export const MENU_ACTION_META: Record<MenuActionId, { label: string; icon: IconName; keywords: string }> = {
  announce: { label: 'Enviar aviso', icon: 'megaphone', keywords: 'announce alert notificación' },
  refresh: { label: 'Refrescar pantallas', icon: 'refresh', keywords: 'reload recargar' },
  'night-on': { label: 'Modo noche ahora', icon: 'moon', keywords: 'night dim noche' },
  'night-off': { label: 'Quitar modo noche', icon: 'sun', keywords: 'night day día' },
  'night-auto': { label: 'Modo noche automático', icon: 'clock', keywords: 'night auto horario' },
  'private-hour': { label: 'Modo privado durante 1 hora', icon: 'lock', keywords: 'privacy private guests invitados' },
  'private-open': { label: 'Modo privado hasta que lo quite', icon: 'lock', keywords: 'privacy private guests invitados' },
  'private-off': { label: 'Quitar modo privado', icon: 'eye', keywords: 'privacy private off' },
  view: { label: 'Ver pantalla', icon: 'external', keywords: 'open screen abrir' },
  backup: { label: 'Crear copia de seguridad ahora', icon: 'archive', keywords: 'backup snapshot' },
};

export interface MenuWorld {
  /** the pages this server has, and their groups */
  pages: readonly NavMeta[];
  groups: readonly NavGroupView[];
  caps: Caps;
  screens: StoredConfig['screens'];
  /** the screen chosen at the top */
  screenId: string;
  /** the address of a screen, null while there is none */
  screenUrl: (id: string) => string | null;
}

export type HeadingRow = { kind: 'heading'; id: string; label: string; own: boolean; hidden: boolean };
export type GroupRow = { kind: 'group'; id: string; label: string; icon: IconName; group: NavGroupView; hidden: boolean; fixed: boolean };
export type EntryRow = {
  kind: 'entry';
  id: string;
  label: string;
  icon: IconName;
  emoji?: string;
  /** what it opens, in small letters */
  about: string;
  item: MenuEntry;
  /** absent for an action that runs here (and for a screen whose address is not known yet) */
  href?: string;
  /** opens in another tab */
  outside: boolean;
  /** what it opens is not there: a screen that was deleted, or something this server does not have */
  gone: '' | 'screen' | 'server';
};
export type MenuRow = HeadingRow | GroupRow | EntryRow;
export type OpenRow = GroupRow | EntryRow;

export const actionOn = (caps: Caps, id: MenuActionId): boolean => allowed(caps, ACTION_FEATURES[`a-${id}`]);

const short = (label: string) => t(label).replace(/\s*\([^()]*\)$/, '');
const settingsAt = (page: string, anchor?: string) => (anchor ? SETTINGS_INDEX.filter((s) => s.route === page && s.anchor === anchor) : []);

/** The name an entry has while nobody writes one. */
export function suggestedName(item: MenuEntry, w: MenuWorld): string {
  const screen = item.kind === 'link' ? undefined : w.screens.find((s) => s.id === item.screen);
  if (item.kind === 'link') {
    const url = menuUrl(item.url);
    return url ? new URL(url).hostname : '';
  }
  if (item.kind === 'action') return item.action === 'view' ? (screen ? t('Abrir {name}', { name: screen.name }) : t('Abrir pantalla')) : t(MENU_ACTION_META[item.action].label);
  const label = short(settingsAt(item.page, item.anchor)[0]?.label ?? w.pages.find((p) => p.id === item.page)?.label ?? item.page);
  return screen ? `${label} · ${screen.name}` : label;
}

export function suggestedIcon(item: MenuEntry, w: MenuWorld): IconName {
  return item.kind === 'link' ? 'globe' : item.kind === 'action' ? MENU_ACTION_META[item.action].icon : w.pages.find((p) => p.id === item.page)?.icon ?? 'link';
}

function entryRow(item: MenuEntry, w: MenuWorld, knownIcon: (n: string) => n is IconName): EntryRow {
  const row: EntryRow = {
    kind: 'entry', id: item.id, item, emoji: item.emoji, outside: item.kind === 'link' || (item.kind === 'action' && item.action === 'view'), gone: '',
    label: item.name || suggestedName(item, w), icon: item.icon && knownIcon(item.icon) ? item.icon : suggestedIcon(item, w), about: '',
  };
  const screen = item.kind === 'link' || !item.screen ? undefined : w.screens.find((s) => s.id === item.screen);
  if (item.kind !== 'link' && item.screen && !screen) row.gone = 'screen';
  if (item.kind === 'link') {
    const url = menuUrl(item.url);
    if (url) {
      row.href = outsideHref(url);
      row.about = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    } else row.gone = 'server';
  } else if (item.kind === 'action') {
    row.about = t('Acción');
    if (!actionOn(w.caps, item.action)) row.gone = 'server';
    if (item.action === 'view' && screen) row.href = w.screenUrl(screen.id) ?? undefined;
  } else {
    const page = w.pages.find((p) => p.id === item.page);
    const named = settingsAt(item.page, item.anchor);
    if (!page || (named.length && !filterSettings(named, w.caps, [item.page]).length)) row.gone = 'server';
    else {
      const group = w.groups.find((g) => g.id === page.group);
      row.about = [...new Set([group && t(group.label), t(page.label)])].filter(Boolean).join(' › ') + (screen ? ` · ${screen.name}` : '');
      row.href = pageHref(page, screen && w.screens.length > 1 ? screen.slug || screen.id : currentSlug(w), item.anchor);
    }
  }
  return row;
}

/** The chosen screen in an address: '' in a house with one. */
export const currentSlug = (w: Pick<MenuWorld, 'screens' | 'screenId'>): string => {
  const s = w.screens.length > 1 ? w.screens.find((x) => x.id === w.screenId) : undefined;
  return s ? s.slug || s.id : '';
};

/** Every row of the menu, the hidden and the dead ones too (the editor lists them); groups without a page here are left out. */
export function menuRows(menu: Menu, w: MenuWorld, knownIcon: (n: string) => n is IconName): MenuRow[] {
  return menu.items.flatMap((it): MenuRow[] => {
    if (it.kind === 'group') {
      const group = w.groups.find((g) => g.id === it.id);
      return group ? [{ kind: 'group', id: it.id, label: t(group.label), icon: group.icon, group, hidden: !!it.hidden, fixed: MENU_FIXED.includes(it.id) }] : [];
    }
    if (it.kind === 'heading') return [{ kind: 'heading', id: it.id, label: it.id === HOUSE_HEADING ? t('Toda la casa') : it.name ?? '', own: it.id !== HOUSE_HEADING, hidden: !!it.hidden }];
    return [entryRow(it, w, knownIcon)];
  });
}

/** Where the admin is. */
export interface Place {
  page: string;
  anchor: string;
  screenId: string;
}

/** The one row that is marked: the entry that opens exactly this place, else the group of the page ('' = none). */
export function markedRow(rows: readonly MenuRow[], at: Place): string {
  let best = '';
  let score = -1;
  for (const r of rows) {
    if (r.kind !== 'entry' || r.gone || r.item.kind !== 'page' || r.item.page !== at.page) continue;
    const { anchor, screen } = r.item;
    if ((anchor && anchor !== at.anchor) || (screen && screen !== at.screenId)) continue;
    const n = (anchor ? 2 : 0) + (screen ? 1 : 0);
    if (n > score) [best, score] = [r.id, n];
  }
  return best || (rows.find((r) => r.kind === 'group' && r.group.pages.some((p) => p.id === at.page))?.id ?? '');
}

export const groupErrors = (g: NavGroupView, errors: Record<string, number>): number => g.pages.reduce((n, p) => n + (errors[p.id] ?? 0), 0);

/** The menu in blocks, each under its heading: without what is hidden (unless it is open or has errors), dead or empty. */
export function menuBlocks(rows: readonly MenuRow[], marked: string, errors: Record<string, number>): { heading: HeadingRow | null; rows: OpenRow[] }[] {
  const out: { heading: HeadingRow | null; rows: OpenRow[] }[] = [{ heading: null, rows: [] }];
  for (const r of rows) {
    if (r.kind === 'heading') {
      if (!r.hidden) out.push({ heading: r, rows: [] });
    } else if (r.kind === 'entry' ? !r.gone : !r.hidden || r.id === marked || groupErrors(r.group, errors) > 0) out[out.length - 1].rows.push(r);
  }
  return out.filter((b) => b.rows.length);
}

/** The shortcuts of the phone's bar; one that is gone leaves its place to the usual ones. */
export function barRows(menu: Menu, rows: readonly MenuRow[]): OpenRow[] {
  const at = (id: string) => rows.find((r): r is OpenRow => r.id === id && (r.kind === 'group' || (r.kind === 'entry' && !r.gone)));
  return [...new Set([...menu.bar, ...DEFAULT_MENU_BAR])].map(at).filter((r): r is OpenRow => !!r).slice(0, DEFAULT_MENU_BAR.length);
}

/* ------------------------------------------------------------------ changes (each gives a new menu) */

/** Move the row at `from` to `to` among the ones the editor lists (`ids`); what it does not list keeps its place. */
export function moveRow(menu: Menu, ids: readonly string[], from: number, to: number): Menu {
  const listed = new Set(ids);
  const byId = new Map(menu.items.map((it) => [it.id, it]));
  const next = moveItem([...ids], from, to).flatMap((id) => byId.get(id) ?? []);
  let k = 0;
  return { ...menu, items: menu.items.map((it) => (listed.has(it.id) ? next[k++] : it)) };
}

export const hideRow = (menu: Menu, id: string, hidden: boolean): Menu => ({
  ...menu,
  items: menu.items.map((it) => (it.id === id && (it.kind === 'group' || it.kind === 'heading') ? { ...it, hidden: hidden || undefined } : it)),
});

/** Put an item in the menu: over the one with its id, else at `at` (default the end). */
export function putItem(menu: Menu, item: MenuItem, at = menu.items.length): Menu {
  if (menu.items.some((it) => it.id === item.id)) return { ...menu, items: menu.items.map((it) => (it.id === item.id ? item : it)) };
  return { ...menu, items: [...menu.items.slice(0, at), item, ...menu.items.slice(at)] };
}

export const dropItem = (menu: Menu, id: string): Menu => ({ items: menu.items.filter((it) => it.id !== id), bar: menu.bar.filter((x) => x !== id) });

/** Shortcut `slot` of the phone's bar; one that was in another place changes places with it. */
export function setBar(menu: Menu, shown: readonly string[], slot: number, id: string): Menu {
  const bar = [...shown];
  const other = bar.indexOf(id);
  if (other >= 0) bar[other] = bar[slot];
  bar[slot] = id;
  return { ...menu, bar };
}

export const ownEntries = (menu: Menu): MenuEntry[] => menu.items.filter((it): it is MenuEntry => it.kind === 'page' || it.kind === 'action' || it.kind === 'link');
export const ownHeadings = (menu: Menu): MenuItem[] => menu.items.filter((it) => it.kind === 'heading' && it.id !== HOUSE_HEADING);

/** Write a menu into a config: nothing at all when it is the usual one. */
export function writeMenu(d: StoredConfig, menu: Menu): void {
  const { menu: _old, ...rest } = d.admin ?? {};
  const stored = sanitizeMenu(menu);
  const admin = { ...rest, ...(stored ? { menu: stored } : {}) };
  if (Object.keys(admin).length) d.admin = admin;
  else delete d.admin;
}

/* ------------------------------------------------------------------ what can be added */

export interface MenuChoice {
  key: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: IconName;
  page: string;
  anchor?: string;
  /** the name, when the place alone would suggest another one (several settings share a card) */
  name?: string;
}

/** Pages, family tabs and every card the settings search knows. */
export function menuChoices(w: MenuWorld): MenuChoice[] {
  const pages = w.pages.filter((p) => p.id !== 'home');
  const groupOf = (p: NavMeta) => t(w.groups.find((g) => g.id === p.group)?.label ?? '');
  return [
    ...pages.map((p): MenuChoice => ({ key: p.id, group: t('Páginas'), label: t(p.label), hint: groupOf(p) === t(p.label) ? undefined : groupOf(p), keywords: p.keywords, icon: p.icon, page: p.id })),
    ...filterSettings(SETTINGS_INDEX, w.caps, pages.map((p) => p.id)).map((s): MenuChoice => {
      const page = pages.find((p) => p.id === s.route)!;
      const own = s.anchor && settingsAt(s.route, s.anchor)[0] !== s;
      return { key: `${s.route}/${s.anchor ?? ''}/${s.label}`, group: t('Ajustes'), label: t(s.label), hint: t(page.label), keywords: s.keywords, icon: page.icon, page: s.route, anchor: s.anchor, ...(own ? { name: short(s.label).slice(0, 40) } : {}) };
    }),
  ];
}

export const menuActions = (w: MenuWorld): MenuActionId[] => MENU_ACTIONS.filter((a) => actionOn(w.caps, a) && (a !== 'view' || w.screens.length > 0));
