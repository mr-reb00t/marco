// The dialogs of Sistema > Menú: an own entry (a page or a card, an action, a link) and an own heading.
import { useMemo, useRef, useState } from 'preact/hooks';
import type { MenuActionId, MenuEntry, MenuItem } from '../../shared/types';
import { MAX_MENU_NAME, menuUrl } from '../../../server/core/menuCore.js';
import { searchItems } from '../components/CommandPalette';
import { Icon, isIcon, type IconName } from '../components/icons';
import { Button, EmojiPicker, Field, Modal, SearchInput, Segmented, Select, TextInput } from '../components/ui';
import { t } from '../i18n';
import { MENU_ACTION_META, menuActions, menuChoices, suggestedIcon, suggestedName, type MenuChoice, type MenuWorld } from '../menu';
import { uid } from '../util';

/** The icons to choose from: the ones that say something on their own (no arrows, no controls). */
const ICONS: IconName[] = [
  'home2', 'home', 'layout', 'monitor', 'calendar', 'clock', 'hourglass', 'users', 'user', 'utensils', 'checklist', 'list', 'star', 'trophy', 'cake', 'photos', 'image', 'camera', 'play', 'music', 'megaphone', 'bell',
  'message', 'cloud', 'sun', 'moon', 'news', 'widget', 'link', 'globe', 'wifi', 'code', 'command', 'key', 'lock', 'shield', 'settings', 'archive', 'folder', 'activity', 'trend', 'coins', 'tag', 'pin', 'target', 'zap', 'power', 'sparkles', 'palette', 'refresh', 'eye',
];

// a keyboard that opens by itself would cover half of the dialog on a phone
const typesAtOnce = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** An address typed without its http://, as people write the one of a router. */
const asUrl = (v: string) => menuUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(v.trim()) ? v : `http://${v.trim()}`);

const actionName = (a: MenuActionId) => (a === 'view' ? t('Abrir pantalla') : t(MENU_ACTION_META[a].label));

type Kind = MenuEntry['kind'];
interface Form {
  kind: Kind;
  place: { page: string; anchor?: string } | null;
  /** '' = the one chosen at the top */
  screen: string;
  action: MenuActionId | null;
  url: string;
  /** null = the suggested one */
  name: string | null;
  icon?: string;
  emoji?: string;
}

const formOf = (it: MenuEntry | undefined, w: MenuWorld): Form => ({
  kind: it?.kind ?? 'page',
  place: it?.kind === 'page' ? { page: it.page, anchor: it.anchor } : null,
  screen: it ? (it.kind !== 'link' && it.screen) || '' : w.screens.length > 1 ? w.screenId : '',
  action: it?.kind === 'action' ? it.action : null,
  url: it?.kind === 'link' ? it.url : '',
  name: it?.name ?? null,
  icon: it?.icon,
  emoji: it?.emoji,
});

export function MenuEntryDialog({ world, item, onClose, onSave }: { world: MenuWorld; item?: MenuEntry; onClose: () => void; onSave: (it: MenuEntry) => void }) {
  const [first] = useState(() => formOf(item, world));
  const [f, setF] = useState(first);
  const [id] = useState(() => item?.id ?? uid('m'));
  const [tried, setTried] = useState(false);
  const put = (p: Partial<Form>) => setF((cur) => ({ ...cur, ...p }));
  const page = f.place && world.pages.find((p) => p.id === f.place!.page);
  const screens = world.screens.map((s) => ({ value: s.id, label: s.name }));

  // what it opens, once it is chosen
  const target: MenuEntry | null =
    f.kind === 'page'
      ? page
        ? { kind: 'page', id, page: page.id, ...(f.place!.anchor ? { anchor: f.place!.anchor } : {}), ...(page.perScreen && f.screen ? { screen: f.screen } : {}) }
        : null
      : f.kind === 'action'
        ? f.action
          ? { kind: 'action', id, action: f.action, ...(f.action === 'view' ? { screen: f.screen || world.screenId } : {}) }
          : null
        : asUrl(f.url)
          ? { kind: 'link', id, url: asUrl(f.url)! }
          : null;
  const usual = target ? suggestedName(target, world) : '';
  const icon = f.icon && isIcon(f.icon) ? f.icon : target ? suggestedIcon(target, world) : 'link';

  const save = () => {
    setTried(true);
    if (!target) return;
    const name = f.name?.trim();
    onSave({ ...target, ...(name && name !== usual ? { name } : {}), ...(f.emoji ? { emoji: f.emoji } : f.icon ? { icon: f.icon } : {}) });
  };

  return (
    <Modal
      title={item ? t('Cambiar la entrada') : t('Añadir al menú')}
      icon="menu"
      onClose={onClose}
      dirty={JSON.stringify(f) !== JSON.stringify(first)}
      autoFocus={typesAtOnce()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" icon="check" disabled={f.kind !== 'link' && !target} onClick={save}>
            {item ? t('Guardar') : t('Añadir')}
          </Button>
        </>
      }
    >
      <div class="stack">
        <Segmented
          full
          value={f.kind}
          onChange={(kind) => put({ kind, name: null })}
          options={[
            { value: 'page', label: t('Página'), icon: 'layout' },
            { value: 'action', label: t('Acción'), icon: 'zap' },
            { value: 'link', label: t('Enlace'), icon: 'globe' },
          ]}
        />
        {f.kind === 'page' &&
          (page ? (
            <Chosen icon={page.icon} label={suggestedName({ kind: 'page', id, page: page.id, anchor: f.place!.anchor }, world)} hint={f.place!.anchor ? t(page.label) : ''} onChange={() => put({ place: null, name: null })} />
          ) : (
            <PlacePicker world={world} onPick={(c) => put({ place: { page: c.page, anchor: c.anchor }, name: c.name ?? null })} />
          ))}
        {f.kind === 'action' && f.action && <Chosen icon={MENU_ACTION_META[f.action].icon} label={actionName(f.action)} hint="" onChange={() => put({ action: null, name: null })} />}
        {f.kind === 'action' && !f.action && (
          <div class="menu-pick menu-pick--actions" role="group" aria-label={t('Acción')}>
            {menuActions(world).map((a) => (
              <button type="button" class="cmdk__item" onClick={() => put({ action: a, name: null })}>
                <span class="cmdk__icon">
                  <Icon name={MENU_ACTION_META[a].icon} size={16} />
                </span>
                <span class="cmdk__label">{actionName(a)}</span>
              </button>
            ))}
          </div>
        )}
        {f.kind === 'link' && (
          <Field label={t('Dirección')} hint={t('Se abre en otra pestaña')} error={tried && !target ? 'Escribe una dirección que empiece por http:// o https://, sin usuario ni contraseña.' : undefined}>
            <TextInput value={f.url} onValue={(url) => put({ url })} type="url" placeholder="http://192.168.1.1" autocomplete="off" maxLength={1024} error={tried && !target} />
          </Field>
        )}
        {f.kind === 'page' && page?.perScreen && world.screens.length > 1 && (
          <Field label={t('Pantalla')}>
            <Select value={f.screen} options={[{ value: '', label: t('La que esté elegida arriba') }, ...screens]} onChange={(screen) => put({ screen })} />
          </Field>
        )}
        {f.kind === 'action' && f.action === 'view' && screens.length > 1 && (
          <Field label={t('Pantalla')}>
            <Select value={f.screen || world.screenId} options={screens} onChange={(screen) => put({ screen })} />
          </Field>
        )}
        {target && (
          <Field label={t('Nombre e icono')}>
            <div class="menu-name">
              <EmojiPicker
                value={f.emoji ?? ''}
                face={f.emoji ? undefined : <Icon name={icon} size={18} />}
                label={t('Elegir icono')}
                onChange={(emoji) => put({ emoji, icon: undefined })}
                top={(close) => (
                  <div class="menu-icons" role="group" aria-label={t('Icono')}>
                    {ICONS.map((n, i) => (
                      <button
                        type="button"
                        class={!f.emoji && n === icon ? 'is-active' : ''}
                        aria-label={t('Icono {n}', { n: i + 1 })}
                        aria-pressed={!f.emoji && n === icon}
                        onClick={() => {
                          put({ icon: n, emoji: undefined });
                          close();
                        }}
                      >
                        <Icon name={n} size={18} />
                      </button>
                    ))}
                  </div>
                )}
              />
              <TextInput value={f.name ?? usual} onValue={(name) => put({ name })} placeholder={usual} maxLength={MAX_MENU_NAME} aria-label={t('Nombre')} />
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}

function Chosen({ icon, label, hint, onChange }: { icon: IconName; label: string; hint: string; onChange: () => void }) {
  return (
    <div class="menu-chosen">
      <Icon name={icon} size={18} />
      <span class="menu-ed__text">
        <strong>{label}</strong>
        {hint && <span class="muted small">{hint}</span>}
      </span>
      <Button size="sm" variant="ghost" onClick={onChange}>
        {t('Cambiar')}
      </Button>
    </div>
  );
}

/** The pages and everything the settings search finds. */
function PlacePicker({ world, onPick }: { world: MenuWorld; onPick: (c: MenuChoice) => void }) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const all = useMemo(() => menuChoices(world), [world]);
  const found = useMemo(() => searchItems(all, q), [all, q]);
  // arrows go from the search to the list and through it; Enter in the search takes the first
  const onKey = (e: KeyboardEvent) => {
    const typing = (e.target as HTMLElement).tagName === 'INPUT';
    if (e.key === 'Enter' && typing) {
      e.preventDefault();
      if (q.trim() && found[0]) onPick(found[0]);
      return;
    }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const stops = [...box.current!.querySelectorAll<HTMLElement>('input, .menu-pick button')];
    stops[stops.indexOf(document.activeElement as HTMLElement) + d]?.focus();
  };
  let last = '';
  return (
    <div class="menu-place" ref={box} onKeyDown={onKey}>
      <SearchInput value={q} onValue={setQ} placeholder={t('Buscar una página o un ajuste…')} />
      <div class="menu-pick">
        {!found.length && <p class="menu-pick__none muted">{t('Sin resultados para “{q}”', { q: q.trim() })}</p>}
        {found.map((c) => {
          const head = !q.trim() && c.group !== last;
          last = c.group;
          return (
            <>
              {head && <div class="cmdk__group">{c.group}</div>}
              <button type="button" key={c.key} class="cmdk__item" onClick={() => onPick(c)}>
                <span class="cmdk__icon">
                  <Icon name={c.icon} size={16} />
                </span>
                <span class="menu-ed__text">
                  <span>{c.label}</span>
                  {c.hint && <span class="muted small">{c.hint}</span>}
                </span>
              </button>
            </>
          );
        })}
      </div>
    </div>
  );
}

export function MenuHeadingDialog({ item, onClose, onSave }: { item?: MenuItem; onClose: () => void; onSave: (it: MenuItem) => void }) {
  const [first] = useState(() => (item?.kind === 'heading' && item.name) || '');
  const [name, setName] = useState(first);
  const [id] = useState(() => item?.id ?? uid('m'));
  const save = () => name.trim() && onSave({ kind: 'heading', id, name: name.trim() });
  return (
    <Modal
      title={item ? t('Cambiar el título') : t('Añadir título')}
      icon="menu"
      size="sm"
      onClose={onClose}
      dirty={name !== first}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" icon="check" disabled={!name.trim()} onClick={save}>
            {item ? t('Guardar') : t('Añadir')}
          </Button>
        </>
      }
    >
      <Field label={t('Título')} hint={t('Va encima de lo que pongas debajo, hasta el título siguiente.')}>
        <TextInput
          value={name}
          onValue={setName}
          maxLength={MAX_MENU_NAME}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
          }}
        />
      </Field>
    </Modal>
  );
}
