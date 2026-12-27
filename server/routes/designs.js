// Community screen designs for the editor, mounted at /api/admin (session):
//   GET /designs                → { designs } the list published on marcohome.app
//   GET /designs/:slug          → { file } one design as a clean screen file, for the editor's own import
//   GET /designs/:slug/preview  → its picture
// Errors: 502 designs_offline (no answer) or designs_invalid (too big, or not what it should be), 404 not_found,
// 409 newer_version (made for a later Marco). server/designs.js
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { DesignsError } from '../core/designsCore.js';
import { createDesigns } from '../designs.js';

const ANSWERS = {
  offline: [502, 'designs_offline'],
  invalid: [502, 'designs_invalid'],
  not_found: [404, 'not_found'],
  newer_version: [409, 'newer_version'],
};

export function designsAdminRouter({ version, designs = createDesigns({ version }) }) {
  const r = Router();
  const route = (fn) => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (!(err instanceof DesignsError)) return next(err);
      if (err.code !== 'not_found') console.warn('[designs]', err.message);
      const [status, error] = ANSWERS[err.code];
      res.set('cache-control', 'no-store').status(status).json({ error });
    }
  };
  r.use('/designs', requireAuth);
  r.get('/designs', route(async (_req, res) => {
    const list = await designs.list();
    res.set('cache-control', 'no-store').json({ designs: list });
  }));
  r.get('/designs/:slug', route(async (req, res) => {
    const file = await designs.design(req.params.slug);
    res.set('cache-control', 'no-store').json({ file });
  }));
  r.get('/designs/:slug/preview', route(async (req, res) => {
    const { bytes, type } = await designs.preview(req.params.slug);
    res.set('cache-control', 'private, max-age=86400').type(type).send(bytes);
  }));
  return r;
}
