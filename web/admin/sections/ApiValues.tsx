// API y webhooks: "Conectar desde Home Assistant" for the Valor card. The owner picks keys and the Home Assistant
// entities that feed them; the page writes one rest_command and one automation that sends all of them together in a
// single request (the hook keeps one update per key every 2 s, and a token may send 30 requests a minute). Below it,
// the values the server has now, with a button to clear one; the ones not updated for a day or not in the rows are
// marked, since a value stays until it is deleted (#64). The pure part (YAML, remembered rows): ../valuesYaml.ts.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AuthMeResponse, HookValueInfo, StoredConfig } from '../../shared/types';
import { VALUE_KEY_RE, canvasCards } from '../../../server/core/canvasCore.js';
import { api, ApiError } from '../api';
import { toast } from '../components/feedback';
import { Button, Callout, Card, Empty, Field, Select, Tag, TextInput } from '../components/ui';
import { relTime, t } from '../i18n';
import { valueLabel } from '../builder/ValueKeyInput';
import { ENTITY_RE, MAX_ROWS, cleanEntity, defaultRows, loadRows, rowProblems, saveRows, staleReason, valuesYaml, yamlKeys, type Kind, type Problem, type Row } from '../valuesYaml';
import { tenantOf } from '../builder/draftStore';
import { caps } from '../caps';

export { valuesYaml };

/** The keys the saved screens show (Valor cards and custom cards bound to a key), in screen order, no repeats. */
export function usedValueKeys(full: StoredConfig): string[] {
  const out: string[] = [];
  for (const s of full.screens ?? []) {
    if (s.layout?.preset !== 'canvas') continue;
    for (const it of canvasCards(s.canvas?.items)) {
      const p = it.props as { key?: string; bind?: { value?: string }[] };
      if (it.kind === 'value' && p.key) out.push(p.key);
      if (it.kind === 'html') for (const b of p.bind ?? []) if (b?.value) out.push(b.value);
    }
  }
  return [...new Set(out)];
}

const PROBLEM: Record<Problem, string> = {
  'key-missing': 'Falta la clave.',
  'key-invalid': 'Clave no válida: solo letras minúsculas sin acentos, números, guion bajo, punto y guion.',
  'entity-missing': 'Falta la entidad.',
  'entity-invalid': 'La entidad debe ser como sensor.nombre, en minúsculas: letras, números y _.',
  'unit-invalid': 'La unidad no puede tener { } % ni #.',
};

export function ValuesHelper({ full, me, base, token, code }: { full: StoredConfig; me: AuthMeResponse; base: string; token: string; code: (yaml: string) => ComponentChildren }) {
  const used = useMemo(() => usedValueKeys(full), [full]);
  // the rows only write the YAML: they are remembered in this browser (per Marco Cloud household, or 'local'), never
  // saved in Marco, and forgotten on sign-out
  const tenant = tenantOf(caps().edition === 'cloud', me);
  const [rows, setRowsState] = useState<Row[]>(() => loadRows(tenant) ?? defaultRows(used));
  const [values, setValues] = useState<HookValueInfo[] | null>(null);
  const load = () =>
    api.hookValues().then(
      (r) => setValues(r.values),
      () => setValues([]),
    );
  useEffect(() => void load(), []);
  const setRows = (next: Row[]) => {
    setRowsState(next);
    saveRows(tenant, next);
  };
  const reset = () => {
    saveRows(tenant, null);
    setRowsState(defaultRows(used));
  };
  const put = (i: number, r: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...r } : x)));
  const clear = async (key: string) => {
    try {
      await api.deleteHookValue(key);
      toast(t('Valor borrado'));
      void load();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  const yaml = valuesYaml(rows, base, token, t('Valores para Marco'), t('configuration.yaml de Home Assistant'), t('EJEMPLO: completa una clave y una entidad arriba. Así todavía no envía tus sensores.'));
  const rowKeys = yamlKeys(rows);
  const now = Date.now();
  const stale = (values ?? []).map((v) => staleReason(v, rowKeys, now));
  const kinds = [
    { value: 'number' as Kind, label: t('Número') },
    { value: 'text' as Kind, label: t('Texto') },
    { value: 'onoff' as Kind, label: t('Encendido o apagado') },
  ];
  return (
    <Card title={t('Conectar desde Home Assistant')} icon="activity" id="api-values" desc={t('Envía el estado de tus sensores a las tarjetas Valor de Personalizado. Una sola automatización manda todas las claves juntas.')}>
      <div class="stack">
        <Callout kind="info">
          {t('Esto solo escribe el YAML que pegas en Home Assistant: en Marco no hay nada que guardar, y estas filas se recuerdan en este navegador. Si cambias algo, copia el YAML de nuevo, pégalo en Home Assistant y reinícialo (o recarga el YAML) para que use el nuevo rest_command.')}
        </Callout>
        {rows.map((r, i) => {
          const problems = rowProblems(r);
          return (
            <div class="api-values__item">
              <div class="api-values__row">
                <Field label={i === 0 ? t('Clave') : undefined}>
                  <TextInput mono value={r.key} maxLength={40} placeholder="solar.today" error={!!r.key && !VALUE_KEY_RE.test(r.key)} onValue={(v) => put(i, { key: v.trim() })} />
                </Field>
                <Field label={i === 0 ? t('Entidad de Home Assistant') : undefined}>
                  <TextInput mono value={r.entity} maxLength={120} placeholder="sensor.solar_energy_today" error={!!r.entity && !ENTITY_RE.test(cleanEntity(r.entity))} onValue={(v) => put(i, { entity: cleanEntity(v) })} />
                </Field>
                <Field label={i === 0 ? t('Se envía como') : undefined}>
                  <Select value={r.kind} options={kinds} onChange={(v) => put(i, { kind: v })} />
                </Field>
                <Field label={i === 0 ? t('Unidad') : undefined}>
                  <TextInput value={r.unit} maxLength={12} placeholder="kWh" disabled={r.kind !== 'number'} onValue={(v) => put(i, { unit: v })} />
                </Field>
                <button type="button" class="icon-btn" aria-label={t('Quitar')} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
              {problems.length > 0 && (
                <p class="api-values__problem small">
                  {problems.map((p) => t(PROBLEM[p])).join(' ')} {t('Esta fila se deja fuera del YAML.')}
                </p>
              )}
            </div>
          );
        })}
        <div class="api-values__links">
          {rows.length < MAX_ROWS && (
            <button type="button" class="link-btn" onClick={() => setRows([...rows, { key: '', entity: '', kind: 'number', unit: '' }])}>
              {t('Añadir clave')}
            </button>
          )}
          <button type="button" class="link-btn muted" onClick={reset}>
            {t('Restablecer')}
          </button>
        </div>
        <p class="muted small">
          {t('Se envía cuando cambia alguna de las entidades, cada 15 minutos y al arrancar Home Assistant, como mucho una vez cada 5 segundos. El token necesita el permiso Valores.')}
        </p>
        {code(yaml)}
        <h4>{t('Valores recibidos')}</h4>
        {values === null ? (
          <div class="skeleton-list">
            <div class="skeleton" />
          </div>
        ) : values.length === 0 ? (
          <Empty icon="activity" title={t('Todavía no ha llegado ningún valor')} />
        ) : (
          <>
            {stale.some(Boolean) && <p class="muted small">{t('Un valor se queda aquí hasta que lo borres, aunque Home Assistant ya no lo envíe. Los marcados como antiguos o fuera del YAML probablemente sobran.')}</p>}
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>{t('Clave')}</th>
                    <th>{t('Valor')}</th>
                    <th>{t('Actualizado')}</th>
                    <th>{t('Pantallas')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {values.map((v, i) => (
                    <tr class={stale[i] ? 'api-values__stale' : undefined} data-key={v.key}>
                      <td>
                        <code class="mono small api-values__key">{v.key}</code>{' '}
                        {stale[i] === 'old' && <Tag title={t('No recibido desde hace más de un día')}>{t('Antiguo')}</Tag>}
                        {stale[i] === 'unlisted' && <Tag title={t('Esta clave no está en las filas de arriba')}>{t('Fuera del YAML')}</Tag>}
                      </td>
                      <td>
                        {valueLabel(v)}
                        {v.label && <span class="muted small"> · {v.label}</span>}
                      </td>
                      <td class="muted" title={v.updatedAt}>
                        {relTime(v.updatedAt)}
                      </td>
                      <td class="muted small">{v.screens.length ? v.screens.join(', ') : t('Ninguna')}</td>
                      <td class="num">
                        <Button size="sm" variant="ghost" icon="trash" onClick={() => clear(v.key)}>
                          {t('Borrar')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
