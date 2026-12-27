// Home Assistant's calendars (Calendarios) and to-do lists (Tareas): picked with the entity picker the rest of the
// admin uses. A calendar becomes one more source of the list; the lists picked are on the card itself.
import type { AppConfig, CalendarSource, HaEntity } from '../../shared/types';
import { atLimit } from '../caps';
import { HaEntitySelect } from '../components/HaEntityPicker';
import { Icon } from '../components/icons';
import { Card, Field } from '../components/ui';
import { t } from '../i18n';
import { guessKind, uid } from '../util';
import type { SectionProps } from './common';

/** Most lists of other apps together (server/core/validate.js MAX_TODO_LISTS). */
const MAX_TODO_LISTS = 10;
const CALENDAR = ['calendar'] as const;
const TODO = ['todo'] as const;

const nameOf = (e: HaEntity | null, id: string) => (e?.name || id).slice(0, 80);

/** Calendarios > Home Assistant: adds a calendar.* entity to the sources. `colorOf` gives the next free colour. */
export function HaCalendarsCard({ cfg, set, colorOf }: SectionProps & { colorOf: (sources: CalendarSource[]) => string }) {
  const taken = cfg.calendar.sources.flatMap((s) => (s.type === 'ha' && s.haEntity ? [s.haEntity] : []));
  const add = (id: string, e: HaEntity | null) => {
    if (!id || taken.includes(id)) return;
    set((d) => {
      if (atLimit('sources', d.calendar.sources.length)) return;
      const name = nameOf(e, id);
      d.calendar.sources.push({
        id: uid('c'), type: 'ha', haEntity: id, name, color: colorOf(d.calendar.sources), emoji: '', kind: guessKind(`${name} ${id}`), enabled: true, refreshMin: 5,
      });
    });
  };
  return (
    <Card id="cal-ha" scope="global" title="Home Assistant" icon="home" desc={t('Los calendarios que ya tienes en Home Assistant. Marco solo los lee.')}>
      <Field label={t('Añadir un calendario')} hint={t('Al elegirlo aparece arriba, con los demás.')}>
        <HaEntitySelect domains={CALENDAR} value="" onChange={add} enabled taken={taken} />
      </Field>
    </Card>
  );
}

/** Tareas > Home Assistant: the todo.* lists shown with the others. */
export function HaTodoCard({ cfg, set }: SectionProps) {
  const lists = cfg.todo.lists ?? [];
  const mine = lists.flatMap((l) => (l.type === 'ha' ? [l] : []));
  const edit = (fn: (l: NonNullable<AppConfig['todo']['lists']>) => NonNullable<AppConfig['todo']['lists']>) => set((d) => void (d.todo.lists = fn(d.todo.lists ?? [])));
  const add = (id: string, e: HaEntity | null) => {
    if (!id || mine.some((l) => l.haEntity === id)) return;
    edit((l) => (l.length >= MAX_TODO_LISTS ? l : [...l, { id: uid('tl'), type: 'ha', haEntity: id, name: nameOf(e, id), enabled: true }]));
  };
  return (
    <Card
      id="todo-ha"
      scope="global"
      title={t('Listas de Home Assistant')}
      icon="home"
      desc={t('Las tareas pendientes de las listas que elijas salen junto a las de aquí, con su fecha. Los cambios se ven al momento.')}
    >
      {mine.length > 0 && (
        <ul class="gcal-list">
          {mine.map((l) => (
            <li>
              <div class="gcal is-on">
                <span class="gcal__name">{l.name || l.haEntity}</span>
                <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => edit((all) => all.filter((x) => x.id !== l.id))}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {lists.length < MAX_TODO_LISTS && (
        <Field label={t('Añadir una lista')}>
          <HaEntitySelect domains={TODO} value="" onChange={add} enabled taken={mine.map((l) => l.haEntity)} />
        </Field>
      )}
    </Card>
  );
}
