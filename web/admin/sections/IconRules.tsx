import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { IconRule } from '../../shared/types';
import { DEFAULT_ICON_RULES } from '../../shared/emoji';
import { confirmDialog } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Card, Chips, ColorPicker, EmojiPicker, Empty, Field, PageHeader, ReorderButtons, RuleNumber, SearchInput, Select, useReorder } from '../components/ui';
import { getLang, t } from '../i18n';
import { mergeWords, splitWords } from '../iconWordLangs';
import { clone, matchIconRule, moveItem, normalize, resolveEmoji, uid } from '../util';
import type { SectionProps } from './common';

const EXAMPLES = ['Cumple de la abuela 🎈', 'Reserva Airbnb – João', 'Check-out apartamento', 'Vuelo a Madrid', 'Dentista Lucía', 'Cena con amigos', 'Pádel'];

/** Words a closed row shows. */
const SHOWN = 3;
/** An emoji without its variation mark, so one typed on a phone finds the same one of a rule. */
const bareEmoji = (s: string) => s.replace(/\uFE0F/g, '');

/** One rule: a line with its place, emoji, colour and first words, that opens to edit all of it. */
function RuleRow(p: {
  rule: IconRule;
  /** its place among all the rules, and among the ones on show (a search leaves some out) */
  index: number;
  total: number;
  at: number;
  shown: number;
  query: string;
  hit: boolean;
  open: boolean;
  /** just added: the cursor goes to its words */
  fresh: boolean;
  errors: SectionProps['errors'];
  onToggle: () => void;
  onChange: (fn: (r: IconRule) => void) => void;
  onRemove: () => void;
  onMove: (from: number, to: number) => void;
  onMoveShown: (from: number, to: number) => void;
  reorder: ReturnType<typeof useReorder>;
}) {
  const { rule: r, open } = p;
  const { own, other } = splitWords(r.match, getLang());
  const found = p.query ? r.match.filter((w) => normalize(w).includes(p.query)) : [];
  // («médico» and «medico» would take two of the three places)
  const seen = new Set<string>();
  const first = [...found, ...own, ...other].filter((w) => !seen.has(normalize(w)) && seen.add(normalize(w))).slice(0, SHOWN);
  const more = r.match.length - first.length;
  const badWords = !!p.errors[`rule.${r.id}.match`];
  const badEmoji = !!p.errors[`rule.${r.id}.emoji`];
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (p.fresh && open) body.current?.querySelector<HTMLInputElement>('.chips input')?.focus();
  }, []);
  const put = (before: string[]) => (after: string[]) => p.onChange((x) => void (x.match = mergeWords(x.match, before, after)));
  return (
    <div class={`rule ${p.hit ? 'is-hit' : ''} ${open ? 'is-open' : ''} ${badWords || badEmoji ? 'is-invalid' : ''}`} {...(p.reorder.rowProps(p.at) as any)}>
      <div class="rule__head">
        <span class="grip" title={t('Arrastra para reordenar')} {...p.reorder.handleProps(p.at)}>
          <Icon name="grip" size={16} />
        </span>
        <RuleNumber index={p.index} count={p.total} onMove={p.onMove} />
        <button type="button" class="rule__sum" aria-expanded={open} aria-controls={`rule-${r.id}`} onClick={p.onToggle}>
          <span class="rule__emoji">{r.emoji || '·'}</span>
          <span class={`rule__dot ${r.color ? '' : 'is-none'}`} style={r.color ? { background: r.color } : undefined} title={r.color ?? t('Sin color propio')} />
          <span class="rule__words">{first.length ? first.join(', ') : <em>{t('Sin palabras')}</em>}</span>
          {more > 0 && (
            <span class="rule__more" role="img" aria-label={t('y {n} palabras más', { n: more })}>
              +{more}
            </span>
          )}
          <Icon name="chevron" size={16} class={`rule__chev ${open ? 'rot-180' : ''}`} />
        </button>
        <ReorderButtons index={p.at} count={p.shown} onMove={p.onMoveShown} />
      </div>
      {open && (
        <div class="rule__body" id={`rule-${r.id}`} ref={body}>
          <div class="rule__look">
            <Field label={t('Emoji')} error={p.errors[`rule.${r.id}.emoji`]}>
              <EmojiPicker size="lg" value={r.emoji} error={badEmoji} onChange={(v) => p.onChange((x) => void (x.emoji = v))} />
            </Field>
            <Field label={t('Color')}>
              <ColorPicker compact allowNone value={r.color} onChange={(v) => p.onChange((x) => void (x.color = v))} />
            </Field>
          </div>
          <Field label={other.length ? t('Tus palabras') : t('Palabras')} error={p.errors[`rule.${r.id}.match`]}>
            <Chips values={own} error={badWords} placeholder={t('Palabras clave (Enter o coma para añadir)')} onChange={put(own)} />
          </Field>
          {other.length > 0 && (
            <Field label={t('En otros idiomas ({n})', { n: other.length })}>
              <Chips values={other} onChange={put(other)} />
            </Field>
          )}
          <div class="row-foot">
            <ReorderButtons index={p.at} count={p.shown} onMove={p.onMoveShown} />
            <Button size="sm" variant="ghost" icon="trash" class="btn--remove" onClick={p.onRemove}>
              {t('Eliminar regla')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function IconRulesSection({ cfg, set, errors }: SectionProps) {
  const rules = cfg.calendar.iconRules;
  const sources = cfg.calendar.sources;
  const [sample, setSample] = useState(() => t('Cumpleaños de María'));
  const [sampleSrc, setSampleSrc] = useState<string>(sources[0]?.id ?? '');
  const src = sources.find((s) => s.id === sampleSrc);
  const match = useMemo(() => matchIconRule(rules, sample), [rules, sample]);
  const emoji = resolveEmoji(rules, src, sample);
  const color = match?.rule.color || src?.color || cfg.screen.accent;

  const move = (from: number, to: number) => set((d) => void (d.calendar.iconRules = moveItem(d.calendar.iconRules, from, to)));
  // open rows; one with an error opens by itself, and stays open once it is fixed
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [fresh, setFresh] = useState('');
  const [q, setQ] = useState('');
  const wrong = rules.filter((r) => ['match', 'emoji', 'color'].some((k) => errors[`rule.${r.id}.${k}`])).map((r) => r.id);
  useEffect(() => {
    if (wrong.length) setOpen((o) => new Set([...o, ...wrong]));
  }, [wrong.join()]);
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const query = normalize(q).trim();
  const shown = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => !query || (rule.emoji && bareEmoji(q).includes(bareEmoji(rule.emoji))) || rule.match.some((w) => normalize(w).includes(query)));
  // with a search on, a row moves past the ones on show
  const moveShown = (from: number, to: number) => shown[from] && shown[to] && move(shown[from].index, shown[to].index);
  const reorder = useReorder(moveShown);
  const add = () => {
    const id = uid('r');
    setQ('');
    setFresh(id);
    setOpen((o) => new Set(o).add(id));
    set((d) => void d.calendar.iconRules.unshift({ id, match: [], emoji: '⭐', color: null }));
  };

  const restore = async () => {
    const ok = await confirmDialog({
      title: t('Restaurar reglas predeterminadas'),
      body: t('Se reemplazarán tus reglas actuales por las predeterminadas.'),
      confirm: t('Restaurar'),
      danger: true,
    });
    if (ok) set((d) => void (d.calendar.iconRules = clone(DEFAULT_ICON_RULES)));
  };

  return (
    <>
      <PageHeader title={t('Iconos automáticos')} desc={t('Reglas que añaden un emoji (y opcionalmente un color) según el título del evento. Se evalúan en orden: gana la primera que coincide.')}>
        <Button variant="ghost" icon="refresh" onClick={restore}>
          {t('Restaurar predeterminadas')}
        </Button>
      </PageHeader>

      <Card id="ico-tester" title={t('Probar reglas')} icon="wand" class="tester">
        <div class="tester__row">
          <Field label={t('Título de un evento')} class="tester__input">
            <input class="input input--lg" value={sample} placeholder={t('Escribe el título de un evento…')} onInput={(e) => setSample(e.currentTarget.value)} />
          </Field>
          {sources.length > 0 && (
            <Field label={t('Calendario')} class="tester__src">
              <Select value={sampleSrc} options={[{ value: '', label: t('(ninguno)') }, ...sources.map((s) => ({ value: s.id, label: `${s.emoji || ''} ${s.name}`.trim() }))]} onChange={setSampleSrc} />
            </Field>
          )}
        </div>
        <div class="tester__preview">
          <div class="event-pill" style={{ '--ev': color } as any}>
            <span class="event-pill__emoji">{emoji || '·'}</span>
            <span class="event-pill__title">{sample || t('Sin título')}</span>
          </div>
          <div class="tester__why small muted">
            {match ? (
              <>
                {t('Regla #{n} · coincide con', { n: match.index + 1 })} <span class="chip chip--static">{match.keyword}</span>
              </>
            ) : emoji ? (
              t('Sin regla: se usa el emoji del calendario')
            ) : (
              t('Ninguna regla coincide')
            )}
          </div>
        </div>
        <div class="quick-add">
          {EXAMPLES.map((key) => t(key)).map((e) => (
            <button type="button" class="pill" onClick={() => setSample(e)}>
              {e}
            </button>
          ))}
        </div>
      </Card>

      <Card
        title={t('Reglas')}
        id="ico-rules"
        scope="global"
        icon="tag"
        desc={t('{n} reglas · sin distinguir mayúsculas ni acentos', { n: rules.length })}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon="plus"
            onClick={add}
          >
            {t('Nueva regla')}
          </Button>
        }
      >
        {rules.length === 0 ? (
          <Empty icon="tag" title={t('Sin reglas')}>
            {t('Añade una regla o restaura las predeterminadas.')}
          </Empty>
        ) : (
          <>
            <div class="rule-find">
              <SearchInput value={q} onValue={setQ} placeholder={t('Buscar una palabra o un emoji')} />
              {query && <span class="muted small" role="status">{t('{n} de {max} reglas', { n: shown.length, max: rules.length })}</span>}
            </div>
            {shown.length === 0 ? (
              <Empty icon="search" title={t('Ninguna regla tiene «{q}»', { q: q.trim() })} />
            ) : (
              <div class="rule-list">
                {shown.map(({ rule, index }, at) => (
                  <RuleRow
                    key={rule.id}
                    rule={rule}
                    index={index}
                    total={rules.length}
                    at={at}
                    shown={shown.length}
                    query={query}
                    hit={match?.rule.id === rule.id}
                    open={open.has(rule.id)}
                    fresh={fresh === rule.id}
                    errors={errors}
                    onToggle={() => toggle(rule.id)}
                    onMove={move}
                    onMoveShown={moveShown}
                    reorder={reorder}
                    onChange={(fn) =>
                      set((d) => {
                        const x = d.calendar.iconRules.find((y) => y.id === rule.id);
                        if (x) fn(x);
                      })
                    }
                    onRemove={() => set((d) => void (d.calendar.iconRules = d.calendar.iconRules.filter((x) => x.id !== rule.id)))}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
