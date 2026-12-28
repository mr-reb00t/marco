// The drawings of the 1.1 presentation. What moves shows its end at once with less motion.
import { useEffect, useState } from 'preact/hooks';
import { MCP_TOOLS } from '../../../../server/core/mcpTools.js';
import { Icon } from '../../components/icons';
import { getLang, t } from '../../i18n';
import { MCP_TOOL_WORDS } from '../../mcpToolWords';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 0, 1... up to `last`, a step at a time (`last` at once with less motion). */
function useSteps(last: number, ms: number): number {
  const [step, setStep] = useState(() => (still() ? last : 0));
  useEffect(() => {
    if (step >= last) return;
    const id = setTimeout(() => setStep(step + 1), ms);
    return () => clearTimeout(id);
  }, [step]);
  return step;
}

/** A phone: a task is dragged up, and then something is added to the shopping. */
export function PhoneLists() {
  const step = useSteps(4, 1300);
  const shopping = step >= 3;
  const rows = shopping ? [t('Leche'), t('Tomates'), t('Pan')] : [t('Regar las plantas'), t('Comprar pilas'), t('Llamar al dentista')];
  // the last one: dragged to the top of the tasks, typed in the shopping
  const at = (i: number) => (!shopping && step === 2 ? (i + 1) % 3 : i);
  return (
    <div class="nd-phone">
      <div class="nd-phone__tabs">
        <span class={shopping ? 'is-on' : ''}>🛒 {t('Compra')}</span>
        <span class={shopping ? '' : 'is-on'}>✅ {t('Tareas')}</span>
      </div>
      <div class="nd-phone__list">
        {rows.map((name, i) => (
          <div key={name} class={`nd-phone__row ${i === 2 && step === 3 ? 'is-out' : ''} ${i === 2 && step === 1 ? 'is-held' : ''}`} style={{ '--at': at(i) }}>
            <i />
            <span>{name}</span>
            {!shopping && <Icon name="grip" size={14} />}
          </div>
        ))}
      </div>
    </div>
  );
}

const PAPER = import.meta.glob<string>('./eink/*.png', { query: '?url', import: 'default' });
const DESIGNS = ['bigCalendar', 'agenda', 'simpleDay'];

/** Three of the server's own e-ink images, one after another (scripts/news-eink.mjs makes them). */
export function Papers() {
  const [src, setSrc] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let alive = true;
    void Promise.all(DESIGNS.map((d) => PAPER[`./eink/${getLang()}-${d}.png`]())).then((urls) => alive && setSrc(urls));
    const id = still() ? undefined : setInterval(() => setAt((n) => (n + 1) % DESIGNS.length), 2800);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return (
    <div class="nd-paper nd-paper--several">
      <div>
        {src.map((s, i) => (
          <img key={s} src={s} width={800} height={480} alt="" class={i === at ? 'is-on' : ''} />
        ))}
      </div>
    </div>
  );
}

const SHOWN = ['get_agenda', 'get_lists', 'add_event', 'add_list_items', 'send_announcement'];

/** Some of what an assistant can do, as its page says it. */
export function Tools() {
  return (
    <ul class="nd-tools">
      {MCP_TOOLS.filter((x) => SHOWN.includes(x.name))
        .sort((a, b) => SHOWN.indexOf(a.name) - SHOWN.indexOf(b.name))
        .map((x, i) => {
          const reads = x.annotations.readOnlyHint;
          return (
            <li key={x.name} style={`--n:${i}`}>
              <Icon name={reads ? 'eye' : 'edit'} size={17} />
              <span>{t(MCP_TOOL_WORDS[x.name].name)}</span>
              <span class={`mcp-tag ${reads ? '' : 'mcp-tag--write'}`}>{reads ? t('Lee') : t('Cambia')}</span>
            </li>
          );
        })}
    </ul>
  );
}
