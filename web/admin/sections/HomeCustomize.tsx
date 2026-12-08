// "Customize" on the Home page (#58): the cards as tiles to drag (mouse, finger or pen, by the grip), move with the
// buttons or the arrow keys on the grip, make half or full width and hide; hidden cards wait below with "Add".
// Nothing is saved until Done.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HomeCard, HomeCardId } from '../../shared/types';
import { Icon, type IconName } from '../components/icons';
import { Button, Segmented } from '../components/ui';
import { t } from '../i18n';
import { moveItem } from '../util';

export const CARD_META: Record<HomeCardId, { title: string; icon: IconName; desc: string }> = {
  quick: { title: 'Acciones rápidas', icon: 'zap', desc: 'Refrescar, modo noche, modo privado y avisos.' },
  screens: { title: 'Pantallas', icon: 'monitor', desc: 'Cada pantalla, si está conectada y su modo privado.' },
  weather: { title: 'Tiempo ahora', icon: 'cloud', desc: 'La temperatura y el tiempo de ahora.' },
  events: { title: 'Próximos eventos', icon: 'calendar', desc: 'Lo que viene en los próximos 7 días.' },
  health: { title: 'Salud de los calendarios', icon: 'activity', desc: 'Si cada calendario se descarga bien.' },
  activity: { title: 'Actividad reciente', icon: 'history', desc: 'Lo último que ha pasado.' },
  alerts: { title: 'Avisos', icon: 'megaphone', desc: 'Avisos activos y mensajes programados.' },
  shortcuts: { title: 'Accesos directos', icon: 'zap', desc: 'Botones grandes a las páginas que más usas.' },
  redeem: { title: 'Canjear un premio', icon: 'star', desc: 'Elige un niño y un premio, y confirma.' },
  stars: { title: 'Dar o quitar estrellas', icon: 'star', desc: 'Para un niño, con un motivo si quieres.' },
  todo: { title: 'Añadir una tarea', icon: 'checklist', desc: 'Apunta una tarea en la lista de Marco.' },
  requests: { title: 'Premios pedidos', icon: 'star', desc: 'Aprueba o rechaza lo que piden los niños.' },
};

type Drag = { id: HomeCardId; x: number; y: number; ox: number; oy: number; w: number; h: number };

export function HomeCustomize(props: {
  cards: HomeCard[];
  /** whether a card can show here at all (its feature on) */
  available: (id: HomeCardId) => boolean;
  onChange: (cards: HomeCard[]) => void;
  onDone: () => void;
  onCancel: () => void;
  onReset: () => void;
  onPickShortcuts: () => void;
  busy: boolean;
}) {
  const { cards, available, onChange } = props;
  const isShown = (c: HomeCard) => !c.hidden && available(c.id);
  const shown = cards.filter(isShown);
  const tray = cards.filter((c) => c.hidden && available(c.id));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, say] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const lastOver = useRef<string | null>(null);

  // smooth moves: every tile slides from where it was to its new place (FLIP)
  const snapshot = () => {
    const m = new Map<string, DOMRect>();
    list.current?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => m.set(el.dataset.card!, el.getBoundingClientRect()));
    before.current = m;
  };
  const order = shown.map((c) => `${c.id}:${c.width}`).join(',');
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    list.current?.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
      const a = prev.get(el.dataset.card!);
      if (!a) return;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (!dx && !dy) return;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => {
        el.style.transition = 'transform 0.2s ease';
        el.style.transform = '';
      });
    });
  }, [order]);

  /** Move the shown card at `from` to `to`; hidden cards keep their places in the list. */
  const move = (from: number, to: number) => {
    if (to < 0 || to >= shown.length || from === to) return;
    snapshot();
    const next = moveItem(shown, from, to);
    let k = 0;
    onChange(cards.map((c) => (isShown(c) ? next[k++] : c)));
    say(t('{card}: posición {n} de {total}', { card: t(CARD_META[next[to].id].title), n: to + 1, total: shown.length }));
  };
  const patch = (id: HomeCardId, p: Partial<HomeCard>) => {
    snapshot();
    onChange(cards.map((c) => (c.id === id ? { ...c, ...p } : c)));
  };
  /** Show a hidden card: it goes after the last shown one. */
  const add = (id: HomeCardId) => {
    snapshot();
    const card = { ...cards.find((c) => c.id === id)!, hidden: false };
    const rest = cards.filter((c) => c.id !== id);
    let at = 0;
    rest.forEach((c, i) => {
      if (isShown(c)) at = i + 1;
    });
    rest.splice(at, 0, card);
    onChange(rest);
    say(t('{card} añadida', { card: t(CARD_META[id].title) }));
  };

  const onDown = (e: PointerEvent, id: HomeCardId) => {
    if (e.button !== 0) return;
    const li = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-card]');
    if (!li) return;
    e.preventDefault();
    const r = li.getBoundingClientRect();
    lastOver.current = null;
    setDrag({ id, x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height });
  };
  // while dragging, the window follows the pointer: the grip moves around in the page, so it cannot keep the capture
  const live = useRef({ drag, shown, move });
  live.current = { drag, shown, move };
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const { drag: d, shown: list, move: mv } = live.current;
      if (!d) return;
      e.preventDefault();
      setDrag({ ...d, x: e.clientX, y: e.clientY });
      if (e.clientY < 70) window.scrollBy(0, -14);
      else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.home-tiles [data-card]');
      const over = el?.dataset.card ?? null;
      if (!over || over === d.id) {
        lastOver.current = null;
        return;
      }
      // the tile that just made room is not taken again until the pointer leaves it (no flicker)
      if (over === lastOver.current) return;
      lastOver.current = over;
      mv(
        list.findIndex((c) => c.id === d.id),
        list.findIndex((c) => c.id === over)
      );
    };
    const onUp = () => {
      const { drag: d, shown: list } = live.current;
      setDrag(null);
      lastOver.current = null;
      if (!d) return;
      const i = list.findIndex((c) => c.id === d.id);
      say(t('{card}: posición {n} de {total}', { card: t(CARD_META[d.id].title), n: i + 1, total: list.length }));
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [drag?.id]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    move(i, i + d);
  };

  const tile = (c: HomeCard, i: number, ghost = false) => {
    const m = CARD_META[c.id];
    return (
      <>
        <button
          type="button"
          class="home-tile__grip"
          aria-label={t('Mover {card}', { card: t(m.title) })}
          title={t('Arrastra para mover, o usa las flechas')}
          tabIndex={ghost ? -1 : 0}
          onPointerDown={(e) => onDown(e, c.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          <Icon name="grip" size={18} />
        </button>
        <span class="card__icon">
          <Icon name={m.icon} size={17} />
        </span>
        <div class="home-tile__text">
          <strong>{t(m.title)}</strong>
          <span class="muted small">{t(m.desc)}</span>
        </div>
        <div class="home-tile__tools">
          {c.id === 'shortcuts' && (
            <Button size="sm" variant="ghost" onClick={props.onPickShortcuts}>
              {t('Elegir páginas')}
            </Button>
          )}
          <Segmented
            size="sm"
            value={c.width}
            onChange={(w) => patch(c.id, { width: w })}
            options={[
              { value: 'half', label: t('Media fila'), title: t('La mitad del ancho, junto a otra tarjeta') },
              { value: 'full', label: t('Fila entera'), title: t('Todo el ancho') },
            ]}
          />
          <div class="reorder">
            <button type="button" class="icon-btn" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t('Subir')} title={t('Subir')}>
              <Icon name="up" size={14} />
            </button>
            <button type="button" class="icon-btn" disabled={i === shown.length - 1} onClick={() => move(i, i + 1)} aria-label={t('Bajar')} title={t('Bajar')}>
              <Icon name="down" size={14} />
            </button>
          </div>
          <button type="button" class="icon-btn" onClick={() => patch(c.id, { hidden: true })} aria-label={t('Quitar {card}', { card: t(m.title) })} title={t('Quitar de Inicio')}>
            <Icon name="eyeOff" size={15} />
          </button>
        </div>
      </>
    );
  };

  return (
    <section class="home-edit" aria-label={t('Personalizar Inicio')}>
      <div class="home-edit__bar">
        <div>
          <h2>{t('Personalizar Inicio')}</h2>
          <p class="muted small">{t('Arrastra las tarjetas por el asa para ordenarlas, o usa las flechas. Se guarda igual en el móvil y en el ordenador.')}</p>
        </div>
        <div class="home-edit__actions">
          <Button variant="ghost" onClick={props.onReset}>
            {t('Restablecer')}
          </Button>
          <Button variant="ghost" onClick={props.onCancel}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" icon="check" loading={props.busy} onClick={props.onDone}>
            {t('Hecho')}
          </Button>
        </div>
      </div>
      <ul class={`home-tiles ${drag ? 'is-dragging' : ''}`} ref={list}>
        {shown.map((c, i) => (
          <li key={c.id} data-card={c.id} class={`home-tile home-tile--${c.width} ${drag?.id === c.id ? 'is-placeholder' : ''}`}>
            {tile(c, i)}
          </li>
        ))}
        {!shown.length && <li class="home-tile home-tile--full home-tile--empty muted small">{t('No hay ninguna tarjeta. Añade alguna de abajo.')}</li>}
      </ul>
      {drag && (
        <div class={`home-tile home-tile--ghost home-tile--${shown.find((c) => c.id === drag.id)?.width ?? 'half'}`} style={{ left: `${drag.x - drag.ox}px`, top: `${drag.y - drag.oy}px`, width: `${drag.w}px`, height: `${drag.h}px` }} aria-hidden="true">
          {tile(shown.find((c) => c.id === drag.id) ?? cards.find((c) => c.id === drag.id)!, -1, true)}
        </div>
      )}
      {tray.length > 0 && (
        <>
          <h3 class="home-edit__sub">{t('Tarjetas que puedes añadir')}</h3>
          <ul class="home-tray">
            {tray.map((c) => {
              const m = CARD_META[c.id];
              return (
                <li class="home-tray__item">
                  <span class="card__icon">
                    <Icon name={m.icon} size={17} />
                  </span>
                  <div class="home-tile__text">
                    <strong>{t(m.title)}</strong>
                    <span class="muted small">{t(m.desc)}</span>
                  </div>
                  <Button size="sm" icon="plus" onClick={() => add(c.id)} aria-label={t('Añadir {card}', { card: t(m.title) })}>
                    {t('Añadir')}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div class="sr-only" aria-live="polite">
        {said}
      </div>
    </section>
  );
}
