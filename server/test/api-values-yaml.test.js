// "Conectar desde Home Assistant" on the API page (web/admin/valuesYaml.ts, #64): the YAML keeps only the complete rows,
// says it is an example when none is, and is the same as before when every row is complete; the rows remembered in the
// browser are checked when read back; and a received value is marked when it looks like a leftover. The web module
// loads through Node's TypeScript type stripping (skipped before Node 22.18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';

nodeModule.registerHooks?.({
  resolve(specifier, context, next) {
    if (/^\.\.?\/[^.]*$/.test(specifier) && context.parentURL?.includes('/web/')) {
      try { return next(`${specifier}.ts`, context); } catch { /* fall through */ }
    }
    return next(specifier, context);
  },
});
const V = await import('../../web/admin/valuesYaml.ts').catch(() => null);
const D = await import('../../web/admin/builder/draftStore.ts').catch(() => null);
const ts = { skip: V && D ? false : 'TypeScript imports need Node >= 22.18' };

const ROWS = [
  { key: 'solar.today', entity: 'sensor.solar_energy_today', kind: 'number', unit: 'kWh' },
  { key: 'door', entity: 'binary_sensor.front_door', kind: 'onoff', unit: 'x' },
  { key: 'msg', entity: 'input_text.note', kind: 'text', unit: '' },
  { key: 'temp', entity: 'sensor.t', kind: 'number', unit: '' },
];
const yaml = (rows) => V.valuesYaml(rows, 'http://h:3000', 'cs_X', 'Values for Marco', 'Home Assistant configuration.yaml', 'EXAMPLE: fill in a key and an entity above.');

// the output of 0.63.0 for ROWS, byte for byte
const BEFORE = "# Home Assistant configuration.yaml\nrest_command:\n  marco_values:\n    url: \"http://h:3000/api/hooks/values\"\n    method: POST\n    headers:\n      Authorization: \"Bearer cs_X\"\n    content_type: \"application/json\"\n    payload: >-\n      {\"values\": [\n        {\"key\": \"solar.today\", \"value\": {{ states(\"sensor.solar_energy_today\") | float(0) }}, \"unit\": \"kWh\"},\n        {\"key\": \"door\", \"value\": {{ is_state(\"binary_sensor.front_door\", 'on') | tojson }}},\n        {\"key\": \"msg\", \"value\": {{ states(\"input_text.note\")[:120] | tojson }}},\n        {\"key\": \"temp\", \"value\": {{ states(\"sensor.t\") | float(0) }}}\n      ]}\n\nautomation marco:\n  - alias: \"Values for Marco\"\n    triggers:\n      - trigger: state\n        entity_id:\n          - sensor.solar_energy_today\n          - binary_sensor.front_door\n          - input_text.note\n          - sensor.t\n      - trigger: time_pattern\n        minutes: \"/15\"\n      - trigger: homeassistant\n        event: start\n    actions:\n      - action: rest_command.marco_values\n      - delay: \"00:00:05\"\n    mode: queued\n    max: 2\n    max_exceeded: silent";

test('every row complete: the YAML is the same as before, with no example line', ts, () => {
  assert.equal(yaml(ROWS), BEFORE);
});

test('no complete row: the YAML starts with a comment saying it is an example to replace', ts, () => {
  for (const rows of [[], [{ key: 'pool.temp', entity: '', kind: 'number', unit: '' }], [{ key: 'pool.temp', entity: 'pool temperature', kind: 'number', unit: '' }]]) {
    const y = yaml(rows);
    assert.ok(y.startsWith('# EXAMPLE: fill in a key and an entity above.\n# Home Assistant configuration.yaml\n'), y.slice(0, 80));
    assert.match(y, /sensor\.solar_energy_today/);
    assert.doesNotMatch(y, /pool/);
  }
});

test('incomplete or invalid rows are left out; the complete ones stay, entities trimmed and lowercased', ts, () => {
  const y = yaml([
    { key: 'pool.temp', entity: '', kind: 'number', unit: '' },
    { key: 'Bad Key', entity: 'sensor.x', kind: 'number', unit: '' },
    { key: 'grid', entity: 'not an entity', kind: 'number', unit: '' },
    { key: 'pv2', entity: '  Sensor.PV_Power_2 ', kind: 'number', unit: 'W' },
  ]);
  assert.doesNotMatch(y, /EXAMPLE|solar|pool|Bad Key|grid/);
  assert.match(y, /\{"key": "pv2", "value": \{\{ states\("sensor\.pv_power_2"\) \| float\(0\) \}\}, "unit": "W"\}/);
  assert.match(y, /entity_id:\n {10}- sensor\.pv_power_2\n/);
  assert.deepEqual(V.rowProblems({ key: '', entity: '', kind: 'number', unit: '' }), ['key-missing', 'entity-missing']);
  assert.deepEqual(V.rowProblems({ key: 'Solar', entity: 'solar', kind: 'number', unit: '' }), ['key-invalid', 'entity-invalid']);
  assert.deepEqual(V.rowProblems({ key: 'a', entity: 'sensor.3d_printer_1', kind: 'number', unit: '' }), []);
  assert.deepEqual(V.rowProblems({ key: 'a', entity: 'sensor.', kind: 'number', unit: '' }), ['entity-invalid']);
  // the unit goes into the Jinja payload: { } % # are refused and the row is left out
  for (const unit of ['{{ 1 }}', 'k}', '%', '#x']) {
    assert.deepEqual(V.rowProblems({ key: 'a', entity: 'sensor.x', kind: 'number', unit }), ['unit-invalid'], unit);
    assert.match(yaml([{ key: 'a', entity: 'sensor.x', kind: 'number', unit }]), /^# EXAMPLE/);
  }
  // a text or on/off row sends no unit, so its unit does not matter
  assert.deepEqual(V.rowProblems({ key: 'a', entity: 'sensor.x', kind: 'text', unit: '{%' }), []);
  assert.deepEqual(V.rowProblems({ key: 'a', entity: 'sensor.x', kind: 'number', unit: '°C / m²' }), []);
});

test('remembered rows: per household (or local), checked when read back, at most 20, all gone on sign-out', ts, () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k),
    key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; },
  };
  const home = D.tenantOf(true, { user: { email: 'a@example.com' }, account: { household: { name: 'Home' } } });
  const other = D.tenantOf(true, { user: { email: 'b@example.com' }, account: { household: { name: 'Flat' } } });
  assert.notEqual(home, other);
  assert.equal(D.tenantOf(false, null), 'local');
  assert.equal(V.rowsStorageKey('local'), 'marco.valuesRows.local');
  assert.equal(V.rowsStorageKey('../x y'), 'marco.valuesRows.local', 'an odd tenant falls back to local');
  V.saveRows(home, ROWS, storage);
  assert.deepEqual(V.loadRows(home, storage), ROWS);
  assert.equal(V.loadRows(other, storage), null, 'another household in this browser does not see them');
  V.saveRows(home, null, storage);
  assert.equal(V.loadRows(home, storage), null);
  V.saveRows(home, ROWS, storage);
  V.saveRows('local', ROWS, storage);
  mem.set('calendar-admin.lang', 'en');
  V.clearAllRows(storage);
  assert.deepEqual([...mem.keys()], ['calendar-admin.lang'], 'sign-out forgets every tenant\'s rows and nothing else');
  assert.equal(V.parseStoredRows('not json'), null);
  assert.equal(V.parseStoredRows('{"key":"x"}'), null);
  const many = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, entity: 'sensor.x', kind: 'number', unit: '' }));
  assert.equal(V.parseStoredRows(JSON.stringify(many)).length, 20);
  assert.deepEqual(V.parseStoredRows(JSON.stringify([null, 5, { key: 7, entity: 'sensor.y', kind: 'evil', unit: 'x'.repeat(50) }])), [{ key: '', entity: 'sensor.y', kind: 'number', unit: 'x'.repeat(12) }]);
  // a storage that throws (private mode, full) is ignored
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
  assert.equal(V.loadRows('http://a:3000', broken), null);
  V.saveRows('http://a:3000', ROWS, broken);
  V.clearAllRows({ get length() { throw new Error('no'); } });
  // a browser where reading localStorage itself throws (SecurityError): nothing breaks
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    assert.equal(V.loadRows('local'), null);
    V.saveRows('local', ROWS);
    V.saveRows('local', null);
    V.clearAllRows();
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
    else delete globalThis.localStorage;
  }
  assert.deepEqual(V.defaultRows([]), [{ key: 'solar.today', entity: '', kind: 'number', unit: '' }]);
  assert.deepEqual(V.defaultRows(['a', 'b']).map((r) => r.key), ['a', 'b']);
});

test('received values: not received for a day is old, a key the YAML does not send is not in the YAML', ts, () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const keys = V.yamlKeys([
    { key: 'pv', entity: 'sensor.pv', kind: 'number', unit: '' },
    { key: 'solar.today', entity: '', kind: 'number', unit: '' },
  ]);
  assert.deepEqual([...keys], ['pv'], 'only the complete rows count');
  assert.equal(V.staleReason({ key: 'pv', updatedAt: '2026-12-11T11:00:00Z' }, keys, now), null);
  assert.equal(V.staleReason({ key: 'pv', updatedAt: '2026-12-09T11:00:00Z' }, keys, now), 'old');
  assert.equal(V.staleReason({ key: 'solar.today', updatedAt: '2026-12-11T11:59:00Z' }, keys, now), 'unlisted');
});
