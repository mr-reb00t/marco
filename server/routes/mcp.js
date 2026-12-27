// The Model Context Protocol server for assistants (Claude, ChatGPT, Home Assistant…): POST /mcp with an API token that has
// the `mcp:read` and/or `mcp:write` scope. See docs/API.md ("Assistants (MCP)"). The protocol is core/mcpCore.js, the tools
// core/mcpTools.js and server/mcp.js.
//
// The token goes in `Authorization: Bearer cs_…`. Clients that only take an address may have it in the path
// (POST /mcp/cs_…): that address is then as secret as the token, like Marco's other private links, and it is taken out
// of every log line (core/activityCore.js).
//
// Order: where it comes from, the token, its scope, the limits, and only then the body.
import express, { Router } from 'express';
import { publicOrigin } from '../lib/net.js';
import { checkRate, findToken, recordRejection, recordUse } from '../tokens.js';
import { getConfig } from '../store.js';
import { hasScope } from '../core/valuesCore.js';
import { handleMcp, parseError, rpcError, ToolError } from '../core/mcpCore.js';
import { MCP_SCOPES, MCP_TOOLS, mcpInstructions, mcpTools } from '../core/mcpTools.js';
import { mcpPartOn, runTool } from '../mcp.js';

export const MCP_PER_MIN = 60;
/** Tools that change something, of those. */
export const MCP_WRITES_PER_MIN = 30;
const BODY = '64kb';

const WRITES = new Set(MCP_TOOLS.filter((t) => t.scope === 'mcp:write').map((t) => t.name));

/** A page of another site may not use this address from someone's browser (assistants call it from a program: no Origin). */
function foreign(req) {
  const origin = req.get('origin');
  if (origin === undefined) return false;
  try {
    const u = new URL(origin);
    return u.host !== req.get('host') && u.origin !== publicOrigin();
  } catch {
    return true;
  }
}

export function mcpRouter({ version }) {
  const r = Router();
  const refuse = (res, status, message) => res.status(status).json(rpcError(undefined, -32600, message));

  r.use((req, res, next) => {
    res.set('cache-control', 'no-store');
    if (foreign(req)) return refuse(res, 403, 'This origin may not use this address');
    if (req.method !== 'POST') return refuse(res.set('allow', 'POST'), 405, 'Use POST');
    const path = /^\/(cs_[A-Za-z0-9_-]+)\/?$/.exec(req.path)?.[1];
    if (!path && req.path !== '/') return refuse(res, 404, 'Not found');
    const given = path ?? /^Bearer\s+(\S+)\s*$/i.exec(req.get('authorization') || '')?.[1];
    const t = given ? findToken(given) : null;
    if (!t) {
      recordRejection({ ip: req.ip, endpoint: 'mcp', reason: given ? 'invalid' : 'missing' });
      res.set('www-authenticate', 'Bearer realm="marco"');
      return refuse(res, 401, given ? 'This API token is not valid' : 'An API token is needed: Authorization: Bearer cs_…');
    }
    if (!MCP_SCOPES.some((s) => hasScope(t.scopes, s))) {
      recordRejection({ ip: req.ip, endpoint: 'mcp', reason: 'scope' });
      return refuse(res, 403, 'This API token has no permission for assistants (mcp:read, mcp:write)');
    }
    const rl = checkRate(`mcp:${t.id}`, Date.now(), MCP_PER_MIN);
    if (!rl.ok) return refuse(res.set('retry-after', String(rl.retryAfterSec)), 429, 'Too many requests, wait a minute');
    req.apiToken = { id: t.id, name: t.name, scopes: t.scopes };
    recordUse(t, { ip: req.ip, endpoint: 'mcp', req });
    next();
  });
  // any content type: the body has to be JSON whatever it says it is, and there is no cookie to protect here
  r.use(express.json({ limit: BODY, type: () => true }), (err, req, res, next) => {
    if (!err) return next();
    if (err.status === 413) return refuse(res, 413, 'The message is too large');
    res.status(400).json(parseError());
  });

  r.post(['/', '/:token'], async (req, res, next) => {
    try {
      const { id, scopes } = req.apiToken;
      const out = await handleMcp(req.body, {
        header: (name) => req.get(name),
        server: { name: 'marco', title: 'Marco', version, instructions: mcpInstructions(getConfig().datetime.timezone) },
        tools: mcpTools({ may: (s) => hasScope(scopes, s), on: mcpPartOn }),
        call: (name, args) => {
          if (WRITES.has(name) && !checkRate(`mcpw:${id}`, Date.now(), MCP_WRITES_PER_MIN).ok) throw new ToolError('Too many changes in a minute. Wait a little and try again.');
          return runTool(name, args, req);
        },
      });
      if (out.error) console.error('[mcp]', out.error);
      if (!out.body) return res.status(out.status).end();
      res.status(out.status).json(out.body);
    } catch (err) {
      next(err);
    }
  });
  return r;
}
