// The Model Context Protocol over HTTP, the part Marco needs: tools, one JSON answer per request, no sessions and no
// streams. Pure: server/routes/mcp.js brings the request and server/mcp.js what each tool does.
//
// Two generations of clients speak to the same address, told apart by the request itself
// (https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning):
//   2026-07-28            every request carries its version and the client's capabilities in params._meta, repeated in the
//                         MCP-Protocol-Version, Mcp-Method and Mcp-Name headers. Methods: server/discover, tools/list, tools/call
//   2025-11-25 and older  `initialize` first, then plain requests. Marco keeps nothing between them: no Mcp-Session-Id.
//                         Methods: initialize, ping, tools/list, tools/call; notifications are taken and ignored
export const MODERN = '2026-07-28';
export const LEGACY = Object.freeze(['2025-11-25', '2025-06-18', '2025-03-26']);
export const VERSIONS = Object.freeze([MODERN, ...LEGACY]);
/** Messages in one 2025-03-26 batch. */
const BATCH_MAX = 10;
/** How long a client may keep the list of tools (it changes with the token's scopes and what the house has on). */
const LIST_TTL_MS = 5 * 60_000;

const META = 'io.modelcontextprotocol/';
const PARSE = -32700;
const INVALID_REQUEST = -32600;
const NO_METHOD = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL = -32603;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Something the assistant can put right (a wrong date, a name that is not there): the answer of the tool, not a protocol error. */
export class ToolError extends Error {}

export const rpcError = (id, code, message, data) => ({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } });
/** The answer to a body that is not JSON. */
export const parseError = () => rpcError(undefined, PARSE, 'Parse error: the body must be one JSON-RPC message');

/** A header value as it was before it was made safe to send (=?base64?…?=). */
function decodeHeader(v) {
  const m = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(v ?? '');
  if (!m) return v;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

/**
 * Answers one HTTP body. `header(name)`: a request header; `server`: { name, title, version, instructions };
 * `tools`: the ones this caller may see; `call(name, args)`: runs one → { text, data }.
 * @returns {Promise<{ status: number, body: object | object[] | null }>}
 */
export async function handleMcp(message, { header, server, tools, call }) {
  const ctx = { header, server, tools, call };
  if (Array.isArray(message)) {
    // only the 2025-03-26 revision had batches
    if (!message.length || message.length > BATCH_MAX || ![undefined, '2025-03-26'].includes(header('mcp-protocol-version'))) return { status: 400, body: rpcError(undefined, INVALID_REQUEST, 'Send one message per request') };
    const out = [];
    for (const m of message) {
      const r = await one(m, ctx);
      if (r.body) out.push(r.body);
    }
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  return one(message, ctx);
}

async function one(m, ctx) {
  if (!isObj(m) || m.jsonrpc !== '2.0') return { status: 400, body: rpcError(undefined, INVALID_REQUEST, 'Not a JSON-RPC 2.0 message') };
  // an answer to a request of the server: Marco makes none, the older transport takes it anyway
  if (m.method === undefined && ('result' in m || 'error' in m)) return { status: 202, body: null };
  if (typeof m.method !== 'string') return { status: 400, body: rpcError(undefined, INVALID_REQUEST, 'method is missing') };
  if (m.id === undefined) return { status: 202, body: null };
  if (typeof m.id !== 'string' && !Number.isInteger(m.id)) return { status: 400, body: rpcError(undefined, INVALID_REQUEST, 'id must be a string or an integer') };
  if (m.params !== undefined && !isObj(m.params)) return { status: 400, body: rpcError(m.id, INVALID_PARAMS, 'params must be an object') };
  const params = m.params ?? {};
  const sent = ctx.header('mcp-protocol-version');
  const own = isObj(params._meta) ? params._meta[`${META}protocolVersion`] : undefined;
  if (own !== undefined || sent === MODERN) return modern(m, params, own, sent, ctx);
  if (sent !== undefined && !LEGACY.includes(sent) && m.method !== 'initialize') return unsupported(m.id, sent);
  return legacy(m, params, ctx);
}

const unsupported = (id, requested) => ({ status: 400, body: rpcError(id, UNSUPPORTED_VERSION, 'Unsupported protocol version', { supported: [...VERSIONS], requested: String(requested).slice(0, 40) }) });

async function modern(m, params, own, sent, ctx) {
  const bad = (code, message) => ({ status: 400, body: rpcError(m.id, code, message) });
  if (typeof own !== 'string') return bad(INVALID_PARAMS, `params._meta needs ${META}protocolVersion`);
  if (sent !== own) return bad(HEADER_MISMATCH, `Header mismatch: MCP-Protocol-Version is ${sent === undefined ? 'missing' : 'not the version in the body'}`);
  if (LEGACY.includes(own)) return legacy(m, params, ctx);
  if (own !== MODERN) return unsupported(m.id, own);
  if (!isObj(params._meta[`${META}clientCapabilities`])) return bad(INVALID_PARAMS, `params._meta needs ${META}clientCapabilities`);
  if (ctx.header('mcp-method') !== m.method) return bad(HEADER_MISMATCH, 'Header mismatch: Mcp-Method is not the method in the body');
  if (m.method === 'tools/call' && decodeHeader(ctx.header('mcp-name')) !== params.name) return bad(HEADER_MISMATCH, 'Header mismatch: Mcp-Name is not the tool in the body');
  const { name, title, version, instructions } = ctx.server;
  const done = (result) => ({ status: 200, body: { jsonrpc: '2.0', id: m.id, result: { resultType: 'complete', ...result, _meta: { [`${META}serverInfo`]: { name, title, version } } } } });
  // the list depends on the token, so nothing on the way may share it
  const cache = { ttlMs: LIST_TTL_MS, cacheScope: 'private' };
  if (m.method === 'server/discover') return done({ supportedVersions: [...VERSIONS], capabilities: { tools: {} }, instructions, ...cache });
  if (m.method === 'tools/list') return done({ tools: ctx.tools.map(wire), ...cache });
  if (m.method === 'tools/call') return callTool(m.id, params, ctx, done);
  return { status: 404, body: rpcError(m.id, NO_METHOD, 'Method not found') };
}

async function legacy(m, params, ctx) {
  const done = (result) => ({ status: 200, body: { jsonrpc: '2.0', id: m.id, result } });
  const { name, title, version, instructions } = ctx.server;
  if (m.method === 'initialize') {
    return done({ protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: { name, title, version }, instructions });
  }
  if (m.method === 'ping') return done({});
  if (m.method === 'tools/list') return done({ tools: ctx.tools.map(wire) });
  if (m.method === 'tools/call') return callTool(m.id, params, ctx, done);
  return { status: 200, body: rpcError(m.id, NO_METHOD, 'Method not found') };
}

/** A tool as it is listed: without what only Marco reads. */
const wire = ({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } });

async function callTool(id, params, ctx, done) {
  const tool = ctx.tools.find((t) => t.name === params.name);
  if (!tool) return { status: 200, body: rpcError(id, INVALID_PARAMS, `Unknown tool: ${String(params.name).slice(0, 60)}`) };
  // some clients send every field, with null for the ones they leave out
  const args = isObj(params.arguments) ? Object.fromEntries(Object.entries(params.arguments).filter(([, v]) => v !== null)) : params.arguments ?? {};
  const failed = (text) => done({ content: [{ type: 'text', text }], isError: true });
  const wrong = schemaError(args, tool.inputSchema);
  if (wrong) return failed(`${wrong}.`);
  try {
    const { text, data } = await ctx.call(tool.name, args);
    return done({ content: [{ type: 'text', text }], ...(data === undefined ? {} : { structuredContent: data }) });
  } catch (err) {
    if (err instanceof ToolError) return failed(err.message);
    return { status: 200, body: rpcError(id, INTERNAL, 'Internal error'), error: err };
  }
}

const TYPES = {
  string: (v) => typeof v === 'string', integer: Number.isInteger, number: (v) => typeof v === 'number' && Number.isFinite(v), boolean: (v) => typeof v === 'boolean', array: Array.isArray, object: isObj,
};
/**
 * Why `v` does not fit a tool's input schema, in words the assistant can act on, or ''. The part of JSON Schema the tools
 * use: type, enum, pattern (told by its first example), lengths, minimum, maximum, items, required, additionalProperties.
 */
export function schemaError(v, s, at = '') {
  const what = at || 'arguments';
  if (s.type && !TYPES[s.type](v)) return `${what} must be ${/^[aeiou]/.test(s.type) ? 'an' : 'a'} ${s.type}`;
  if (s.enum && !s.enum.includes(v)) return `${what} must be one of: ${s.enum.join(', ')}`;
  if (typeof v === 'string') {
    if (s.maxLength !== undefined && v.length > s.maxLength) return `${what} is longer than ${s.maxLength} characters`;
    if (s.minLength !== undefined && v.trim().length < s.minLength) return `${what} is empty`;
    if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) return `${what} must be written like ${s.examples?.[0]}`;
  }
  if (typeof v === 'number') {
    if (s.minimum !== undefined && v < s.minimum) return `${what} must be at least ${s.minimum}`;
    if (s.maximum !== undefined && v > s.maximum) return `${what} must be at most ${s.maximum}`;
  }
  if (Array.isArray(v)) {
    if (s.minItems !== undefined && v.length < s.minItems) return `${what} is empty`;
    if (s.maxItems !== undefined && v.length > s.maxItems) return `${what} has more than ${s.maxItems} entries`;
    for (let i = 0; s.items && i < v.length; i++) {
      const e = schemaError(v[i], s.items, `${what}[${i}]`);
      if (e) return e;
    }
  }
  if (isObj(v) && s.properties) {
    for (const k of s.required ?? []) if (v[k] === undefined) return `${k} is required`;
    for (const [k, x] of Object.entries(v)) {
      if (!Object.hasOwn(s.properties, k)) {
        if (s.additionalProperties === false) return `there is no argument called ${k.slice(0, 40)}; the arguments are: ${Object.keys(s.properties).join(', ') || 'none'}`;
      } else {
        const e = schemaError(x, s.properties[k], at ? `${at}.${k}` : k);
        if (e) return e;
      }
    }
  }
  return '';
}
