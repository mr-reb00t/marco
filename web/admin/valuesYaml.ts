// "Conectar desde Home Assistant" on the API page (sections/ApiValues.tsx): the pure part. The rows (key, entity, how
// it is sent, unit) only write the YAML the owner pastes in Home Assistant; nothing is saved in Marco, so the rows are
// remembered in this browser (localStorage, one entry per Marco Cloud household or 'local', gone on sign-out). A row that is not complete is left out of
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
export type Problem = 'key-missing' | 'key-invalid' | 'entity-missing' | 'entity-invalid' | 'unit-invalid';

/** A unit goes into the Jinja payload: these would start a template, a statement or a comment there. */
const UNIT_BAD_RE = /[{}%#]/;
export function rowProblems(r: Row): Problem[] {
  const out: Problem[] = [];
  const key = r.key.trim();
  const entity = cleanEntity(r.entity);
  if (!key) out.push('key-missing');
  else if (!VALUE_KEY_RE.test(key)) out.push('key-invalid');
  if (!entity) out.push('entity-missing');
  else if (!ENTITY_RE.test(entity)) out.push('entity-invalid');
  if (r.kind === 'number' && UNIT_BAD_RE.test(r.unit)) out.push('unit-invalid');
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

const PREFIX = 'marco.valuesRows.';
const safeTenant = (t: string | null | undefined) => (t && /^[A-Za-z0-9_-]{1,80}$/.test(t) ? t : 'local');

/**
 * The localStorage entry for the rows of `tenant`: the Marco Cloud household (its hash, as the builder drafts use) or
 * 'local' on a self-hosted server, so two households in one browser never share rows. All of them go on sign-out.
 */
export const rowsStorageKey = (tenant: string | null | undefined): string => `${PREFIX}${safeTenant(tenant)}`;

type RowStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** This browser's localStorage, or null (missing, or blocked: reading it can throw a SecurityError). */
function browserStorage(): RowStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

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

/** The remembered rows of `tenant`, or null (none, unreadable, or no storage). */
export function loadRows(tenant: string | null | undefined, storage?: Pick<Storage, 'getItem'> | null): Row[] | null {
  try {
    const s = storage === undefined ? browserStorage() : storage;
    return parseStoredRows(s?.getItem(rowsStorageKey(tenant)));
  } catch {
    return null;
  }
}

/** Remember the rows of `tenant` (null forgets them). Storage errors (full, private mode, blocked) are ignored. */
export function saveRows(tenant: string | null | undefined, rows: Row[] | null, storage?: Pick<Storage, 'setItem' | 'removeItem'> | null): void {
  try {
    const s = storage === undefined ? browserStorage() : storage;
    if (rows) s?.setItem(rowsStorageKey(tenant), JSON.stringify(rows.slice(0, MAX_ROWS)));
    else s?.removeItem(rowsStorageKey(tenant));
  } catch {
    /* ignore */
  }
}

/** Forget the rows of every tenant (sign-out), as the builder drafts are. */
export function clearAllRows(storage?: Pick<Storage, 'key' | 'length' | 'removeItem'> | null): void {
  try {
    const s = storage === undefined ? (browserStorage() as Storage | null) : storage;
    if (!s) return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    /* ignore */
  }
}

export const DAY_MS = 24 * 3600 * 1000;

/** The keys the YAML sends: those of the complete rows. */
export const yamlKeys = (rows: Row[]): Set<string> => new Set(rows.filter((r) => !rowProblems(r).length).map((r) => r.key.trim()));

/**
 * Why a received value looks like a leftover: 'old' when it has not arrived for over a day, 'unlisted' when its key is
 * not one the YAML sends (yamlKeys), null otherwise. Either way it stays until it is deleted.
 */
export function staleReason(v: { key: string; updatedAt: string }, rowKeys: Set<string>, now = Date.now()): 'old' | 'unlisted' | null {
  const at = Date.parse(v.updatedAt);
  if (Number.isFinite(at) && now - at > DAY_MS) return 'old';
  if (!rowKeys.has(v.key)) return 'unlisted';
  return null;
}
