// "Conectar desde Home Assistant" on the API page (sections/ApiValues.tsx): the pure part. The rows (key, entity, how
// it is sent, unit) only write the YAML the owner pastes in Home Assistant; nothing is saved in Marco, so the rows are
// remembered in this browser (localStorage, one entry per server address). A row that is not complete is left out of
// the YAML, and when no row is complete the YAML says it is only an example (#64).
import { VALUE_KEY_RE } from '../../server/core/canvasCore.js';

export type Kind = 'number' | 'text' | 'onoff';
export interface Row {
  key: string;
  entity: string;
  kind: Kind;
  unit: string;
}

export const MAX_ROWS = 20;
const KINDS: Kind[] = ['number', 'text', 'onoff'];

/** A Home Assistant entity id: a lowercase domain, a dot and an object id (letters, digits and _). */
export const ENTITY_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/** The entity as Home Assistant knows it: no spaces around it, lowercase (entity ids always are). */
export const cleanEntity = (s: string): string => String(s ?? '').trim().toLowerCase();

/** What keeps a row out of the YAML: [] when it is complete. */
export type Problem = 'key-missing' | 'key-invalid' | 'entity-missing' | 'entity-invalid';
export function rowProblems(r: Row): Problem[] {
  const out: Problem[] = [];
  const key = r.key.trim();
  const entity = cleanEntity(r.entity);
  if (!key) out.push('key-missing');
  else if (!VALUE_KEY_RE.test(key)) out.push('key-invalid');
  if (!entity) out.push('entity-missing');
  else if (!ENTITY_RE.test(entity)) out.push('entity-invalid');
  return out;
}

/** The Jinja expression that sends an entity's state as a number, a text or true/false. */
function valueExpr(r: Row): string {
  const e = JSON.stringify(r.entity);
  if (r.kind === 'number') return `{{ states(${e}) | float(0) }}`;
  if (r.kind === 'onoff') return `{{ is_state(${e}, 'on') | tojson }}`;
  // the hook refuses texts over 120 characters, so a long state is cut here
  return `{{ states(${e})[:120] | tojson }}`;
}

/**
 * rest_command and automation for the complete rows of `rows`. When none is complete, the example key and entity
 * are used and the YAML starts with `# {example}` so it is not pasted by mistake.
 */
export function valuesYaml(rows: Row[], base: string, token: string, alias: string, header: string, example = 'Example: fill in a key and an entity above'): string {
  const ok = rows.filter((r) => !rowProblems(r).length).map((r) => ({ ...r, key: r.key.trim(), entity: cleanEntity(r.entity) }));
  const items = ok.map((r) => `        {"key": ${JSON.stringify(r.key)}, "value": ${valueExpr(r)}${r.unit && r.kind === 'number' ? `, "unit": ${JSON.stringify(r.unit)}` : ''}}`);
  const entities = [...new Set(ok.map((r) => r.entity))];
  return `${ok.length ? '' : `# ${example}\n`}# ${header}
rest_command:
  marco_values:
    url: "${base}/api/hooks/values"
    method: POST
    headers:
      Authorization: "Bearer ${token}"
    content_type: "application/json"
    payload: >-
      {"values": [
${items.join(',\n') || '        {"key": "solar.today", "value": {{ states(\'sensor.solar_energy_today\') | float(0) }}, "unit": "kWh"}'}
      ]}

automation marco:
  - alias: "${alias}"
    triggers:
      - trigger: state
        entity_id:
${(entities.length ? entities : ['sensor.solar_energy_today']).map((e) => `          - ${e}`).join('\n')}
      - trigger: time_pattern
        minutes: "/15"
      - trigger: homeassistant
        event: start
    actions:
      - action: rest_command.marco_values
      - delay: "00:00:05"
    mode: queued
    max: 2
    max_exceeded: silent`;
}

/** The new rows for these keys (the keys the screens use, else the example key). */
export const defaultRows = (keys: string[]): Row[] => (keys.length ? keys : ['solar.today']).slice(0, MAX_ROWS).map((key) => ({ key, entity: '', kind: 'number', unit: '' }));

/** The localStorage entry for the rows of the server at `base`, so another install opened in this browser has its own. */
export const rowsStorageKey = (base: string): string => `marco-admin.values-rows:${base}`;

/** Rows read back from storage, checked: null when there is nothing usable. */
export function parseStoredRows(raw: string | null | undefined): Row[] | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  return data
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r))
    .slice(0, MAX_ROWS)
    .map((r) => ({
      key: str(r.key, 40),
      entity: str(r.entity, 120),
      kind: KINDS.includes(r.kind as Kind) ? (r.kind as Kind) : 'number',
      unit: str(r.unit, 12),
    }));
}

/** The remembered rows for `base`, or null (none, unreadable, or no storage). */
export function loadRows(base: string, storage: Pick<Storage, 'getItem'> | null = globalThis.localStorage ?? null): Row[] | null {
  try {
    return parseStoredRows(storage?.getItem(rowsStorageKey(base)));
  } catch {
    return null;
  }
}

/** Remember the rows for `base` (null forgets them). Storage errors (full, private mode) are ignored. */
export function saveRows(base: string, rows: Row[] | null, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = globalThis.localStorage ?? null): void {
  try {
    if (rows) storage?.setItem(rowsStorageKey(base), JSON.stringify(rows.slice(0, MAX_ROWS)));
    else storage?.removeItem(rowsStorageKey(base));
  } catch {
    /* ignore */
  }
}

export const DAY_MS = 24 * 3600 * 1000;

/**
 * Why a received value looks like a leftover: 'old' when it has not changed for over a day, 'unlisted' when its key is
 * not one of the rows above, null otherwise. Either way it stays until it is deleted.
 */
export function staleReason(v: { key: string; updatedAt: string }, rowKeys: Set<string>, now = Date.now()): 'old' | 'unlisted' | null {
  const at = Date.parse(v.updatedAt);
  if (Number.isFinite(at) && now - at > DAY_MS) return 'old';
  if (!rowKeys.has(v.key)) return 'unlisted';
  return null;
}
