// The drawing of the 1.2 presentation: a kid asks to turn stars into money, and a grown-up approves it. Shows its end at
// once with less motion.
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
