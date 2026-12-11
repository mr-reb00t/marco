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
const ts = { skip: V ? false : 'TypeScript imports need Node >= 22.18' };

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
});

test('remembered rows: per server address, checked when read back, at most 20', ts, () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  V.saveRows('http://a:3000', ROWS, storage);
  assert.deepEqual(V.loadRows('http://a:3000', storage), ROWS);
  assert.equal(V.loadRows('http://b:3000', storage), null);
  V.saveRows('http://a:3000', null, storage);
  assert.equal(V.loadRows('http://a:3000', storage), null);
  assert.equal(V.parseStoredRows('not json'), null);
  assert.equal(V.parseStoredRows('{"key":"x"}'), null);
  const many = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, entity: 'sensor.x', kind: 'number', unit: '' }));
  assert.equal(V.parseStoredRows(JSON.stringify(many)).length, 20);
  assert.deepEqual(V.parseStoredRows(JSON.stringify([null, 5, { key: 7, entity: 'sensor.y', kind: 'evil', unit: 'x'.repeat(50) }])), [{ key: '', entity: 'sensor.y', kind: 'number', unit: 'x'.repeat(12) }]);
  // a storage that throws (private mode, full) is ignored
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
  assert.equal(V.loadRows('http://a:3000', broken), null);
  V.saveRows('http://a:3000', ROWS, broken);
  assert.deepEqual(V.defaultRows([]), [{ key: 'solar.today', entity: '', kind: 'number', unit: '' }]);
  assert.deepEqual(V.defaultRows(['a', 'b']).map((r) => r.key), ['a', 'b']);
});

test('received values: older than a day is old, a key not in the rows is not in the YAML', ts, () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const keys = new Set(['pv']);
  assert.equal(V.staleReason({ key: 'pv', updatedAt: '2026-12-11T11:00:00Z' }, keys, now), null);
  assert.equal(V.staleReason({ key: 'pv', updatedAt: '2026-12-09T11:00:00Z' }, keys, now), 'old');
  assert.equal(V.staleReason({ key: 'solar.today', updatedAt: '2026-12-11T11:59:00Z' }, keys, now), 'unlisted');
});
