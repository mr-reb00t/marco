// The admin's page of the assistants: every tool the server offers has a name and a description in every language of the
// admin, and the page is there only with features.mcp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCP_TOOLS } from '../core/mcpTools.js';
import { healthBody } from '../capabilities.js';
import { loadWebModules } from './webModules.js';

const [{ MCP_TOOL_WORDS }, { EN, PT }, nl, da, pl, de, ca, fr, it, family, phone, nav, { capsFrom }] = await loadWebModules(
  '/web/admin/mcpToolWords.ts', '/web/admin/i18n-dict.ts', ...['nl', 'da', 'pl', 'de', 'ca', 'fr', 'it'].map((l) => `/web/admin/i18n-dict-${l}.ts`),
  '/web/admin/i18n-dict-family.ts', '/web/admin/i18n-dict-phone.ts', '/web/admin/navFilter.ts', '/web/admin/caps.ts',
);

test('every tool of the server has a name and a description in the ten languages', () => {
  assert.deepEqual(Object.keys(MCP_TOOL_WORDS).sort(), MCP_TOOLS.map((x) => x.name).sort());
  const maps = { en: EN, pt: PT, fr: { ...fr.FR, ...phone.FR_PHONE }, it: { ...it.IT, ...phone.IT_PHONE } };
  for (const [lang, mod] of Object.entries({ nl, da, pl, de, ca })) maps[lang] = { ...mod[lang.toUpperCase()], ...family[`${lang.toUpperCase()}_FAMILY`] };
  for (const [tool, { name, desc }] of Object.entries(MCP_TOOL_WORDS)) {
    assert.ok(name && desc, tool);
    for (const [lang, rows] of Object.entries(maps)) for (const k of [name, desc]) assert.ok(rows[k]?.trim(), `${tool} in ${lang}: ${k}`);
  }
});

test('the page is after API y webhooks, only with features.mcp, and the old address of the card opens it', () => {
  const ids = (features) => {
    const h = healthBody({ version: '1.0.0', env: {} });
    return nav.filterNav(nav.NAV_ITEMS, capsFrom({ ...h, features: { ...h.features, ...features } })).filter((n) => n.group === 'connect').map((n) => n.id);
  };
  assert.deepEqual(ids({}), ['connections', 'spotify', 'api', 'assistants']);
  assert.deepEqual(ids({ mcp: false }), ['connections', 'spotify', 'api']);
  // an assistant comes in with an API token
  assert.ok(!ids({ apiTokens: false }).includes('assistants'));
  assert.deepEqual(nav.parseRoute('#/api/api-mcp'), { id: 'assistants', anchor: '' });
});
