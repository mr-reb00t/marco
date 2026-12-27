// The drawings of the 1.0 presentation, about the admin itself: its own icons and names, so they follow this house's
// menu and language. What moves is CSS (news.css), once, and shows its end at once with less motion.
import { useEffect, useState } from 'preact/hooks';
import { BrandMark } from '../../components/BrandMark';
import { Icon, type IconName } from '../../components/icons';
import { getLang, t } from '../../i18n';
import type { NavGroupView } from '../../navFilter';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Every page of the admin, thrown about, goes to its group. */
export function Tidy({ groups }: { groups: readonly NavGroupView[] }) {
  let n = 0;
  return (
    <div class="nd-tidy">
      {groups.map((g, i) => (
        <div class="nd-tidy__g" key={g.id}>
          <span class="nd-tidy__name">{t(g.label)}</span>
          <span class="nd-tidy__pages">
            {g.pages.map((p) => {
              const k = n++;
              // the same mess every time: to the side where there is room, up or down, and turned
              const x = ((k * 37) % 46) * (i % 2 ? -1 : 1);
              const y = ((k * 53) % 60) - (i / groups.length) * 50 - 6;
              return (
                <i key={p.id} style={`--x:${x}cqw;--y:${y}cqh;--r:${((k * 71) % 90) - 45}deg;--n:${k}`}>
                  <Icon name={p.icon} size={13} />
                </i>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}

type Row = { id: string; label: string; icon: IconName; emoji?: string; own?: boolean };

/** The menu changes: one goes up, one is hidden, two are added. */
export function OwnMenu({ groups }: { groups: readonly NavGroupView[] }) {
  const [step, setStep] = useState(() => (still() ? 4 : 0));
  useEffect(() => {
    if (step >= 4) return;
    const id = setTimeout(() => setStep(step + 1), step ? 1500 : 1000);
    return () => clearTimeout(id);
  }, [step]);
  const usual: Row[] = groups.filter((g) => ['home', 'screen', 'calendar', 'family', 'media', 'info'].includes(g.id)).map((g) => ({ id: g.id, label: t(g.label), icon: g.icon }));
  const all: Row[] = [...usual, { id: 'announce', label: t('Enviar aviso'), icon: 'megaphone', own: true }, { id: 'router', label: 'Router', icon: 'globe', emoji: '🌐', own: true }];
  const order = all.map((r) => r.id).filter((id) => !(step >= 2 && id === 'media') && !(step < 3 && id === 'announce') && !(step < 4 && id === 'router'));
  if (step >= 1 && order.includes('family')) order.splice(1, 0, ...order.splice(order.indexOf('family'), 1));
  const now = ['', 'family', 'media', 'announce', 'router'][step];
  return (
    <div class="nd-menu">
      {all.map((r) => {
        const at = order.indexOf(r.id);
        return (
          <div key={r.id} class={`nav__item nd-menu__row ${r.id === 'home' ? 'is-active' : ''} ${at < 0 ? 'is-out' : ''} ${r.id === now && !still() ? 'is-now' : ''}`} style={{ '--at': at < 0 ? (r.own ? order.length : usual.findIndex((u) => u.id === r.id)) : at }}>
            {r.emoji ? <span class="nav__emoji">{r.emoji}</span> : <Icon name={r.icon} size={18} />}
            <span class="nav__label">{r.label}</span>
            <span class="nd-menu__mark">
              <Icon name={r.own ? (r.id === 'router' ? 'external' : 'pushpin') : r.id === 'media' ? 'eyeOff' : 'grip'} size={14} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Marco in the middle of what it talks to. `cloud`: of what an assistant reaches in Marco Cloud. */
export function Around({ cloud = false }: { cloud?: boolean }) {
  const things: { icon: IconName; name: string }[] = [
    ...(cloud
      ? [{ icon: 'utensils', name: t('Menús') }, { icon: 'megaphone', name: t('Avisos') }] satisfies { icon: IconName; name: string }[]
      : [{ icon: 'home', name: 'Home Assistant' }, { icon: 'wifi', name: 'MQTT' }] satisfies { icon: IconName; name: string }[]),
    { icon: 'calendar', name: t('Calendarios') },
    { icon: 'sparkles', name: t('Asistentes (MCP)') },
    { icon: 'checklist', name: t('Listas') },
    { icon: 'code', name: t('API y webhooks') },
  ];
  return (
    <div class="nd-around">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[[19, 19], [81, 19], [15, 50], [85, 50], [19, 81], [81, 81]].map(([x, y]) => (
          <path key={`${x}${y}`} d={`M${x} ${y} L50 50`} vector-effect="non-scaling-stroke" />
        ))}
      </svg>
      <span class="nd-around__hub">
        <BrandMark size={58} />
      </span>
      {things.map((x, i) => (
        <span class="nd-around__it" key={x.name} style={`--n:${i}`}>
          <Icon name={x.icon} size={20} />
          <span>{x.name}</span>
        </span>
      ))}
    </div>
  );
}

const PAPER = import.meta.glob<string>('./eink/*.png', { query: '?url', import: 'default' });

/** The server's own e-ink image, in a panel (scripts/news-eink.mjs makes them). */
export function Paper() {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    void PAPER[`./eink/${getLang()}.png`]().then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div class="nd-paper">
      <div>{src && <img src={src} width={800} height={480} alt="" />}</div>
    </div>
  );
}

export function Ready() {
  return (
    <div class="nd-ready">
      <BrandMark size={132} />
      <span>
        <Icon name="check" size={22} />
      </span>
    </div>
  );
}
