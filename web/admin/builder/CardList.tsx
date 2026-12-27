// The cards of the screen as a list. On a phone a landscape screen takes the top of the editor and this fills the rest:
// a tap selects a card (small ones are hard to hit on the stage) and its menu has the quick actions.
import type { CanvasConfig, WidgetDef } from '../../shared/types';
import { Icon } from '../components/icons';
import { t } from '../i18n';
import { HIDDEN_TEXT, WHY_ICON, type HiddenWhy } from './hiddenWhy';
import { itemIcon, itemKindName } from './kinds';
import { itemOf, tabOrder, type Orient } from './model';

export function CardList({ cv, orient, widgets, why, cramped, onSelect, onMenu }: {
  cv: CanvasConfig;
  orient: Orient;
  widgets: WidgetDef[];
  why: Map<string, HiddenWhy>;
  cramped: Set<string>;
  onSelect: (id: string) => void;
  onMenu: (id: string, at: { x: number; y: number }) => void;
}) {
  const ids = tabOrder(cv, orient);
  if (!ids.length) return <p class="bld-list__empty muted small">{t('Aún no hay tarjetas. Pulsa «Añadir» para poner la primera.')}</p>;
  return (
    <ul class="bld-list" aria-label={t('Tarjetas')}>
      {ids.map((id) => {
        const it = itemOf(cv, id)!;
        const kind = it.kind === 'widget' ? widgets.find((w) => w.id === (it.props as { widgetId?: string }).widgetId)?.name || t('Widget') : t(itemKindName(it));
        const name = it.style.title ? `${it.style.title} · ${kind}` : kind;
        const w = why.get(id);
        return (
          <li key={id}>
            <button type="button" class="bld-list__card" onClick={() => onSelect(id)}>
              <Icon name={itemIcon(it)} size={17} />
              <span class="bld-list__name">{name}</span>
              {w ? (
                <span class="bld-list__note">
                  <Icon name={WHY_ICON[w]} size={14} /> {t(HIDDEN_TEXT[w].badge)}
                </span>
              ) : cramped.has(id) ? (
                <span class="bld-list__note is-warn">
                  <Icon name="alert" size={14} /> {t('No cabe')}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={`${t('Más')}: ${name}`}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                onMenu(id, { x: r.left, y: r.bottom });
              }}
            >
              <Icon name="more" size={16} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
