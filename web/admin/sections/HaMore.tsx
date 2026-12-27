// Home Assistant > the rest of what the two do together: where its calendars and lists are added, and the integration that
// puts Marco's screens in Home Assistant (homeassistant/integration).
import { has } from '../caps';
import { Card } from '../components/ui';
import { t } from '../i18n';
import { setIntent } from '../intent';
import { REPO_URL } from '../../shared/project';

export function HaMoreCard() {
  return (
    <Card id="ha-more" title={t('Más con Home Assistant')} icon="link">
      <ul class="ha-more">
        <li>
          <strong>{t('Calendarios')}</strong>
          <p class="muted small">
            {t('Muestra los calendarios de Home Assistant junto a los demás.')} <a href="#/calendars/cal-ha">{t('Añadir un calendario')}</a>
          </p>
        </li>
        <li>
          <strong>{t('Listas de tareas')}</strong>
          <p class="muted small">
            {t('La compra y las demás listas, que se marcan también desde la pantalla.')} <a href="#/todo/todo-ha">{t('Añadir una lista')}</a>
          </p>
        </li>
        {has('haIntegration') && has('apiTokens') && (
          <li>
            <strong>{t('Marco dentro de Home Assistant')}</strong>
            <p class="muted small">
              {t('Con la integración de Marco, cada pantalla es un dispositivo: si está conectada, qué muestra, modo noche, modo privado y avisos.')}{' '}
              {has('haApp') ? t('Cuando esté instalada, Home Assistant la ofrece por su cuenta en Ajustes > Dispositivos y servicios.') : t('Necesita un token con el permiso «Home Assistant».')}{' '}
              <a href={`${REPO_URL}/blob/main/docs/INTEGRATIONS.md#marco-inside-home-assistant`} target="_blank" rel="noopener noreferrer">
                {t('Cómo se instala')}
              </a>
              {!has('haApp') && (
                <>
                  {' · '}
                  <a href="#/api" onClick={() => setIntent('api', 'integration')}>
                    {t('Crear token')}
                  </a>
                </>
              )}
            </p>
          </li>
        )}
      </ul>
    </Card>
  );
}
