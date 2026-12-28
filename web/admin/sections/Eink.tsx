// "Tinta electrónica" (server/eink.js), a page of its own under "Esta pantalla": the picture of this screen for an e-ink
// panel, as it will be, what goes in it, and the address the panel asks for it.
import { useEffect, useState } from 'preact/hooks';
import type { EinkStatus } from '../../shared/types';
import { EINK_DEFAULTS, EINK_DESIGNS, EINK_PANELS, EINK_REFRESH, EINK_SIZE, EINK_ZOOM, einkQuery, type EinkDesign, type EinkParams } from '../../../server/core/einkCore.js';
import { api, ApiError } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { CopyField } from '../components/share';
import { Button, Callout, Card, Field, NumberInput, PageHeader, Segmented, Select, Slider, ToggleRow } from '../components/ui';
import { shareOrigin } from '../components/DisplayAccess';
import { useDisplayLinks } from '../displayLinks';
import { relTime, t } from '../i18n';
import { noAddress, serverOrigin } from '../origin';
import type { SectionProps } from './common';
import { CodeBlock } from './Api';

const PANEL_NAMES: Record<string, string> = { trmnl: 'TRMNL, Waveshare (800×480)', inkplate10: 'Inkplate 10 (1200×825)', kindle6: 'Kindle (600×800)', kindle: 'Kindle Paperwhite (1072×1448)', spectra: 'Spectra 6 (800×480)', acep: 'ACeP (800×480)' };
/** Named as the layouts of a screen they take after (Layout.tsx PRESETS). */
const DESIGNS: Record<EinkDesign, [string, string]> = {
  today: ['Hoy', 'El día en grande, lo de hoy y los próximos días.'],
  bigCalendar: ['Calendario grande', 'El mes, con las semanas que tenga el calendario de esta pantalla.'],
  twoWeeks: ['Dos semanas', 'Esta semana y la siguiente, con más sitio para cada día.'],
  agenda: ['Agenda', 'Los próximos días que tienen algo, uno tras otro.'],
  people: ['Por persona', 'Una columna por persona (por calendario): hoy, mañana y lo siguiente.'],
  board: ['Tablero', 'Tareas, cumpleaños, cuentas atrás y el mensaje del día, con una agenda corta. Las tareas no salen en modo privado.'],
  simpleDay: ['Día sencillo', 'El día y lo siguiente en letra muy grande, para personas mayores o para leerlo desde lejos.'],
  photoFrame: ['Marco de fotos', 'Una foto del fondo de esta pantalla, con la fecha y lo siguiente en una esquina. Hay otra cada vez que toca pedir la imagen.'],
};
const COLORS: [string, string][] = [['2', 'Blanco y negro'], ['4', '4 grises'], ['16', '16 grises'], ['bwr', 'Negro, blanco y rojo'], ['bwry', 'Negro, blanco, rojo y amarillo'], ['6', '6 colores (Spectra 6)'], ['7', '7 colores (ACeP)']];
const inRange = (v: number) => Number.isInteger(v) && v >= EINK_SIZE.min && v <= EINK_SIZE.max;

export function EinkSection({ cfg, set, screenId, saved }: SectionProps) {
  const [status, setStatus] = useState<EinkStatus | null>(null);
  const [p, setP] = useState<EinkParams>({ width: 800, height: 480, rotate: 0, colors: '2', format: 'png', dither: false, zoom: 100 });
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState({ src: '', loading: true, failed: false });
  const origin = shareOrigin(useDisplayLinks(saved).data) || serverOrigin();
  const isSaved = saved.screens.some((s) => s.id === screenId);
  const e = { ...EINK_DEFAULTS, ...cfg.screen.eink };
  const mine = status?.screens.find((s) => s.screenId === screenId);

  useEffect(() => {
    api.eink().then((s) => {
      setStatus(s);
      // the panel that already asks for this screen: start with its size
      const last = s.screens.find((x) => x.screenId === screenId)?.last;
      if (last) setP((x) => ({ ...x, width: last.width, height: last.height, colors: last.colors }));
    }, () => undefined);
  }, [screenId]);

  const okSize = inRange(p.width) && inRange(p.height) && p.width * p.height <= EINK_SIZE.pixels;
  const query = einkQuery(p);
  // the picture with the switches as they are here, saved or not; the rest of the screen, as saved
  const src = okSize && isSaved ? `/api/admin/eink/${encodeURIComponent(screenId)}/image?${query.replace(/&format=\w+/, '')}&design=${e.design}&weather=${+e.weather}&birthday=${+e.birthday}&todo=${+e.todo}&r=${saved.revision}` : '';
  useEffect(() => {
    if (!src) return;
    const timer = setTimeout(() => setShot({ src, loading: true, failed: false }), shot.src ? 350 : 0);
    return () => clearTimeout(timer);
  }, [src]);

  const upd = (x: Partial<EinkParams>) => setP((o) => ({ ...o, ...x }));
  const option = (k: 'design' | 'weather' | 'birthday' | 'todo' | 'refreshMin', v: boolean | number | string) => set((d) => {
    const x = { ...d.screen.eink, [k]: v };
    if (v === EINK_DEFAULTS[k]) delete x[k];
    if (Object.keys(x).length) d.screen.eink = x;
    else delete d.screen.eink;
  });
  const uses = (part: 'weather' | 'birthday' | 'todo') => EINK_DESIGNS.find((d) => d.id === e.design)?.parts.includes(part);
  const panel = EINK_PANELS.find((x) => x.width === p.width && x.height === p.height && x.colors === p.colors)?.id ?? 'other';
  const act = async (fn: () => Promise<EinkStatus>, done: string) => {
    setBusy(true);
    try {
      setStatus(await fn());
      toast(done);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const renew = async () => {
    if (await confirmDialog({ title: t('¿Cambiar la dirección?'), body: t('La de ahora deja de funcionar al instante. Tendrás que poner la nueva en el panel.'), confirm: t('Nueva dirección'), danger: true })) await act(() => api.newEinkKey(screenId), t('Dirección nueva creada'));
  };
  const drop = async () => {
    if (await confirmDialog({ title: t('¿Quitar la dirección?'), body: t('El panel dejará de recibir la imagen.'), confirm: t('Quitar'), danger: true })) await act(() => api.removeEinkKey(screenId), t('Dirección quitada'));
  };
  const url = mine ? `${origin}${mine.path}?${query}` : '';
  const upright = p.rotate === 90 || p.rotate === 270 ? p.width > p.height : p.width < p.height;
  const mono = p.colors === '2';
  // the panel is only drawn again when the picture changed: a 304 comes as `cached`
  const esphome = `http_request:
  timeout: 20s

image:
  - platform: online_image
    id: marco
    url: "${url.replace(/&?format=\w+/, '')}"
    format: PNG
    type: ${mono ? 'BINARY' : ['4', '16'].includes(p.colors) ? 'GRAYSCALE' : 'RGB565'}
    update_interval: ${e.refreshMin}min
    on_download_finished:
      - if:
          condition:
            lambda: 'return !cached;'
          then:
            - component.update: panel

display:
  - platform: epaper_spi
    id: panel
    # ${t('modelo y pines de tu panel')}
    update_interval: never
    lambda: |-
      it.image(0, 0, id(marco)${mono ? ', Color::WHITE, Color::BLACK' : ''});`;

  return (
    <>
      <PageHeader scope="screen" title={t('Tinta electrónica')} desc={t('Una imagen de esta pantalla para un panel de tinta electrónica, en el diseño que elijas.')} />
      {status && !status.available ? (
        <Callout kind="warn">{t('En este servidor falta la biblioteca de imágenes (sharp), que no existe para su procesador. Sin ella no hay imagen.')}</Callout>
      ) : !isSaved ? (
        <Callout>{t('Guarda la pantalla para ver su imagen.')}</Callout>
      ) : (
        <>
          <Card id="eink-panel" scope="screen" title={t('Panel')} icon="news">
            <div class="eink">
              <div class="eink__view">
                <div class={`eink__frame ${shot.loading ? 'is-loading' : ''}`} style={{ aspectRatio: okSize ? `${p.width} / ${p.height}` : '5 / 3', maxWidth: okSize && p.width < p.height ? '300px' : undefined }}>
                  {shot.src && !shot.failed && <img src={shot.src} alt={t('Vista previa de la imagen')} onLoad={() => setShot((s) => ({ ...s, loading: false }))} onError={() => setShot((s) => ({ ...s, loading: false, failed: true }))} />}
                  {shot.failed && <span class="muted small">{t('No se pudo crear la imagen.')}</span>}
                </div>
                <p class="muted small">
                  {okSize ? `${p.width}×${p.height}` : t('Entre {min} y {max} píxeles por lado', { min: EINK_SIZE.min, max: EINK_SIZE.max })} · {t('Usa los calendarios, el idioma y el modo privado de esta pantalla.')}
                </p>
              </div>
              <div class="stack eink__opts">
                <Field label={t('Diseño')} hint={t(DESIGNS[e.design][1])}>
                  <Select value={e.design} options={EINK_DESIGNS.map((d) => ({ value: d.id, label: t(DESIGNS[d.id][0]) }))} onChange={(v) => option('design', v)} />
                </Field>
                <Field label={t('Panel')}>
                  <Select
                    value={panel}
                    options={[...EINK_PANELS.map((x) => ({ value: x.id, label: PANEL_NAMES[x.id] ?? x.id })), { value: 'other', label: t('Otro tamaño') }]}
                    onChange={(id) => { const x = EINK_PANELS.find((y) => y.id === id); if (x) upd({ width: x.width, height: x.height, colors: x.colors }); }}
                  />
                </Field>
                <div class="grid grid--2">
                  <Field label={t('Anchura')}><NumberInput value={p.width} suffix="px" min={EINK_SIZE.min} max={EINK_SIZE.max} error={!okSize} onValue={(width) => upd({ width })} /></Field>
                  <Field label={t('Altura')}><NumberInput value={p.height} suffix="px" min={EINK_SIZE.min} max={EINK_SIZE.max} error={!okSize} onValue={(height) => upd({ height })} /></Field>
                </div>
                <Field label={t('Colores')}><Select value={p.colors} options={COLORS.map(([value, label]) => ({ value, label: t(label) }))} onChange={(colors) => upd({ colors })} /></Field>
                <Field label={t('Girar')} hint={upright ? t('Diseño vertical') : t('Diseño horizontal')}>
                  <Segmented full value={p.rotate} options={[0, 90, 180, 270].map((v) => ({ value: v, label: `${v}°` }))} onChange={(rotate) => upd({ rotate })} />
                </Field>
                <Field label={t('Archivo')}><Select value={p.format} options={[{ value: 'png', label: 'PNG' }, { value: 'bmp', label: 'BMP' }, { value: 'bmp24', label: 'BMP (24 bits)' }]} onChange={(format) => upd({ format })} /></Field>
                <Field label={t('Tamaño de letra')}><Slider value={p.zoom} min={EINK_ZOOM.min} max={EINK_ZOOM.max} step={5} format={(v) => `${v}%`} onChange={(zoom) => upd({ zoom })} /></Field>
                {!['2', '4', '16'].includes(p.colors) && <ToggleRow label={t('Mezclar colores con puntos')} hint={t('Imita los colores de tus calendarios que el panel no tiene.')} checked={p.dither} onChange={(dither) => upd({ dither })} />}
              </div>
            </div>
          </Card>
          <Card id="eink-shows" scope="screen" title={t('Qué mostrar')} icon="checklist">
            {uses('weather') && <ToggleRow label={t('Tiempo')} hint={cfg.weather.enabled ? undefined : t('El tiempo está apagado en esta pantalla.')} checked={e.weather} onChange={(v) => option('weather', v)} />}
            {uses('birthday') && <ToggleRow label={e.design === 'board' ? t('Cumpleaños') : t('Próximo cumpleaños')} checked={e.birthday} onChange={(v) => option('birthday', v)} />}
            {uses('todo') && <ToggleRow label={t('Tareas')} hint={t('Las listas elegidas para las tareas de esta pantalla. No salen en modo privado.')} checked={e.todo} onChange={(v) => option('todo', v)} />}
            <Field label={t('Pedir la imagen como mucho cada')} hint={t('Marco le dice al panel cuánto puede dormir: menos si un evento acaba antes, y toda la noche si el modo noche está activado.')}>
              <Select value={e.refreshMin} options={EINK_REFRESH.map((m) => ({ value: m, label: m < 60 ? t('{n} min', { n: m }) : t('{n} h', { n: m / 60 }) }))} onChange={(v) => option('refreshMin', v)} />
            </Field>
          </Card>
          <Card id="eink-link" scope="screen" title={t('Dirección de la imagen')} icon="link">
            <div class="stack">
              {mine ? (
                <>
                  {origin ? (
                    <Field label={t('Dirección de la imagen')} hint={t('Quien la tenga ve esta imagen, y nada más. Ponla en el panel tal cual.')}>
                      <CopyField value={url} />
                    </Field>
                  ) : <Callout kind="warn">{noAddress()}</Callout>}
                  <div class="row-actions">
                    <Button size="sm" icon="refresh" loading={busy} onClick={() => void renew()}>{t('Nueva dirección')}</Button>
                    <Button size="sm" variant="ghost" icon="trash" disabled={busy} onClick={() => void drop()}>{t('Quitar')}</Button>
                    <span class="muted small">{mine.last ? t('El panel la pidió {when} ({size})', { when: relTime(mine.last.at), size: `${mine.last.width}×${mine.last.height}` }) : t('Ningún panel la ha pedido todavía.')}</span>
                  </div>
                  {origin && (
                    <details class="mqtt-more">
                      <summary>{t('Ejemplo para ESPHome')}</summary>
                      <CodeBlock lang="yaml" code={esphome} />
                    </details>
                  )}
                </>
              ) : (
                <div class="row-actions">
                  <Button variant="primary" icon="link" loading={busy} disabled={!status} onClick={() => void act(() => api.newEinkKey(screenId), t('Dirección creada'))}>{t('Crear dirección')}</Button>
                  <span class="muted small">{t('Hasta que la crees, nadie puede pedir la imagen.')}</span>
                </div>
              )}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
