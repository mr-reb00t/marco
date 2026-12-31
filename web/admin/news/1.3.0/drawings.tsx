// The drawing of the 1.3 presentation: the background of a Custom screen changes from a colour to a video, and the admin says
// which screen cannot play it. It shows its end at once with less motion.
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { Clouds } from '../1.2.0/drawings';
import { useSteps } from '../steps';

export function VideoOption() {
  const step = useSteps(2, 1600);
  const on = step ? 1 : 3;
  return (
    <div class="nd-sky nd-bg">
      <div class={`nd-sky__tv nd-bg__tv ${step ? '' : 'is-plain'}`}>
        <Clouds />
        <div class="nd-bg__cards">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <i key={i} />
          ))}
        </div>
      </div>
      <div class="nd-bg__pick" style={`--on:${on}`}>
        {[t('Foto'), t('Vídeo'), t('Animado'), t('Color')].map((name, i) => (
          <span key={name} class={i === on ? 'is-on' : ''}>
            {name}
          </span>
        ))}
      </div>
      <div class={`nd-bg__warn ${step === 2 ? 'is-in' : ''}`}>
        <Icon name="alert" size={16} />
        <span>{t('No se puede reproducir en {screens}. Prueba con un MP4 (H.264) a 1080p y 30 fps.', { screens: t('Cocina') })}</span>
      </div>
    </div>
  );
}
