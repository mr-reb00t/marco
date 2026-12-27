// Google, Microsoft and Spotify come back to Marco's own address after a sign-in, and none of them opens inside a frame. In
// Home Assistant's sidebar that cannot work, so their buttons open the admin at its own address in a new tab.
import { choiceDialog } from './components/feedback';
import { t } from './i18n';
import { caps } from './caps';
import { inSidebar } from './origin';

/** In Home Assistant's sidebar: says so and offers to open `route` outside. True when it was handled here. */
export async function connectOutside(route: string): Promise<boolean> {
  if (!inSidebar) return false;
  // PUBLIC_URL when there is one: it is the address those services send the browser back to
  const origin = caps().adminOrigin;
  const go = await choiceDialog<'open'>({
    title: t('Se vincula fuera de Home Assistant'),
    body: origin
      ? t('Esta cuenta solo se puede vincular en la dirección propia de Marco. Entra allí con la contraseña de Marco (se pone en Seguridad) y vuelve después.')
      : t('Esta cuenta solo se puede vincular en la dirección propia de Marco, y su puerto está desactivado en la configuración de la app.'),
    choices: origin ? [{ value: 'open', label: t('Abrir Marco'), kind: 'primary' }] : [],
    closeX: true,
  });
  if (go) window.open(`${origin}/admin/#/${route}`, '_blank', 'noopener');
  return true;
}
