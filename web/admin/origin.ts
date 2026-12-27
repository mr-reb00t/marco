// The address of this Marco for other devices and programs: links and QR codes for screens and phones, webhook examples.
import { BASE } from '../shared/base';
import { caps } from './caps';
import { t } from './i18n';

/** The admin is open in Home Assistant's sidebar: this page's own address is Home Assistant's. */
export const inSidebar = BASE !== '';

/**
 * Where others reach this server: this page's own origin, or in Home Assistant's sidebar the app's own port
 * (health.displayOrigin; '' when that port is off).
 */
export const serverOrigin = (): string => (inSidebar ? (caps().displayOrigin ?? '') : location.origin);

/** What to say where an address goes and serverOrigin() is ''. */
export const noAddress = (): string => t('Marco no tiene ahora una dirección propia: su puerto está desactivado. Actívalo en Home Assistant, en la configuración de la app, y vuelve aquí para ver la dirección.');
