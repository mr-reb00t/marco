// The drawings of the 1.2 presentation: a kid asks to turn stars into money, and a grown-up approves it; and clouds that
// drift behind a calendar while they are darkened. Each shows its end at once with less motion.
import { moneyText } from '../../../shared/money';
import { Icon } from '../../components/icons';
import { locale, t } from '../../i18n';
import { useSteps } from '../steps';

const STARS = 20;
const WORTH = 200;

export function StarsToMoney() {
  const step = useSteps(3, 1500);
  const asked = step === 2;
  const done = step === 3;
  const say = (amount: number, signed = false) => moneyText(amount, 'EUR', locale(), signed);
  return (
    <div class="nd-phone nd-kid">
      <div class="nd-kid__who">
        <span>🦊</span>
        <b>⭐ {done ? 25 : 25 + STARS}</b>
        <b>💰 {say(done ? 1250 + WORTH : 1250)}</b>
      </div>
      <div class="nd-kid__ask">
        <strong>{t('Cambiar estrellas por dinero')}</strong>
        <span>
          {STARS} ⭐ = {say(WORTH)}
        </span>
        <span class={`nd-kid__btn ${step === 1 ? 'is-pressed' : ''} ${asked ? 'is-asked' : ''} ${done ? 'is-done' : ''}`}>
          {done && <Icon name="check" size={15} />}
          {done ? say(WORTH, true) : asked ? t('Pedido, espera a un adulto') : t('Pedirlo')}
        </span>
      </div>
      <div class={`nd-kid__row ${done ? 'is-in' : ''}`}>
        <span>{t('{stars} ⭐ cambiadas', { stars: STARS })}</span>
        <b>{say(WORTH, true)}</b>
      </div>
    </div>
  );
}

const PUFFS = ['0 0 1', '34 9 0.8', '66 -3 1.15', '96 12 0.7'];

/** Clouds that drift, for a screen (.nd-sky__tv). */
export function Clouds() {
  return (
    <div class="nd-sky__clouds">
      {['far', 'near'].map((k) => (
        <svg key={k} class={`is-${k}`} viewBox="0 0 130 40" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          {PUFFS.map((p) => {
            const [x, y, s] = p.split(' ');
            return (
              <g key={p} transform={`translate(${x} ${y}) scale(${s})`}>
                <ellipse cx="12" cy="24" rx="19" ry="9" />
                <circle cx="6" cy="19" r="8" />
                <circle cx="17" cy="16" r="10" />
                <circle cx="26" cy="21" r="7" />
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  );
}

export function CloudsBehind() {
  const dark = useSteps(1, 1600) === 1;
  return (
    <div class="nd-sky">
      <div class={`nd-sky__tv ${dark ? 'is-dark' : ''}`}>
        <Clouds />
        <div class="nd-sky__cal">
          {Array.from({ length: 28 }, (_, i) => (
            <span key={i} class={i === 9 ? 'is-today' : ''}>
              {i + 1}
              {[3, 12, 19, 22].includes(i) && <i class={i % 2 ? 'is-warm' : ''} />}
            </span>
          ))}
        </div>
      </div>
      <div class="nd-sky__bar">
        <Icon name="sun" size={17} />
        <span>
          <i class={dark ? 'is-dark' : ''} />
        </span>
        <Icon name="moon" size={17} />
      </div>
    </div>
  );
}
