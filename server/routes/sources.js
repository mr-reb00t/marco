// Photo folders, MQTT and the e-ink image: the admin's side (docs/API.md). Mounted at /api/admin (session, CSRF, JSON).
//   GET    /photo-folders                 PhotoFoldersStatus: what is in each folder, the roots, the stored copies
//   GET    /photo-folders/browse?path=    the folders inside one of this server (none: the allowed roots)
//   POST   /photo-folders/test            { type, path | url, user, password?, insecureTls?, id? }
//   PUT    /photo-folders/:id/password    { password, url, user } ('' removes it)
//   POST   /photo-folders/:id/scan        read the list of files again now
//   DELETE /photo-folders/cache           delete the stored copies
//   GET    /mqtt                          MqttStatus
//   POST   /mqtt/test                     the settings of the page, with a password typed or stored
//   PUT    /mqtt/password                 { password, host, port, tls, user } ('' removes it)
//   GET    /eink                          EinkStatus
//   POST   /eink/:screenId/key            a new address for a screen; DELETE removes it
//   GET    /eink/:screenId/image          the picture, for the admin's preview
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import * as folders from '../photoFolders.js';
import { FOLDER_ID_RE, davUrl, sanitizeFolders } from '../core/folderCore.js';
import { mqttStatus, setMqttPassword, testMqtt } from '../mqtt.js';
import { sanitizeMqtt } from '../core/mqttCore.js';
import { einkPreview, einkStatus, newEinkKey, removeEinkKey } from '../eink.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
/** A password as typed: at most 512 characters, no line breaks. */
const passwordIn = (v) => (v === undefined ? '' : typeof v === 'string' && v.length <= 512 && !/[\r\n\0]/.test(v) ? v : null);

/** Tests (a folder, a broker): 30 a minute. */
let tests = [];
function fewTests(req, res, next) {
  const now = Date.now();
  tests = tests.filter((x) => now - x < 60_000);
  if (tests.length >= 30) return res.status(429).json({ error: 'rate_limited' });
  tests.push(now);
  next();
}

export function sourcesAdminRouter() {
  const r = Router();
  r.use(['/photo-folders', '/mqtt', '/eink'], requireAuth, (req, res, next) => { res.set('cache-control', 'private, no-store'); next(); });

  r.get('/photo-folders', wrap(async (req, res) => res.json(await folders.folderStatus())));
  r.get('/photo-folders/browse', (req, res) => {
    try {
      res.json(folders.browse(typeof req.query.path === 'string' ? req.query.path : ''));
    } catch (err) {
      if (!(err instanceof folders.FolderError)) throw err;
      res.status(400).json({ error: err.code });
    }
  });
  r.post('/photo-folders/test', fewTests, wrap(async (req, res) => {
    const b = body(req);
    const password = passwordIn(b.password);
    const bad = [];
    const [f] = sanitizeFolders([{ ...b, name: 'test' }], (path) => bad.push(path), () => 'pf_test');
    if (!f || bad.length || password === null) return res.json({ ok: false, error: b.type === 'webdav' ? 'invalid_url' : 'not_allowed' });
    res.json(await folders.testFolder(f, password));
  }));
  r.put('/photo-folders/:id/password', (req, res) => {
    const b = body(req);
    const password = passwordIn(b.password);
    const url = davUrl(b.url);
    if (!FOLDER_ID_RE.test(req.params.id) || password === null || (password && !url)) return res.status(400).json({ error: 'invalid' });
    folders.setFolderPassword(req.params.id, { password, url, user: typeof b.user === 'string' ? b.user.trim().slice(0, 200) : '' }, { req });
    res.json({ set: Boolean(password) });
  });
  r.post('/photo-folders/:id/scan', wrap(async (req, res) => {
    const f = getConfig().photoFolders?.find((x) => x.id === req.params.id);
    if (!f) return res.status(404).json({ error: 'not found' });
    // a large NAS takes minutes: the page asks for the state meanwhile
    await Promise.race([folders.scan(f), new Promise((done) => { setTimeout(done, 1500); })]);
    res.json(await folders.folderStatus());
  }));
  r.delete('/photo-folders/cache', (req, res) => res.json({ ok: true, freed: folders.clearCache() }));

  r.get('/mqtt', (req, res) => res.json(mqttStatus()));
  r.post('/mqtt/test', fewTests, wrap(async (req, res) => {
    const b = body(req);
    const password = passwordIn(b.password);
    let bad = '';
    sanitizeMqtt({ ...b, enabled: true }, (path) => { bad ||= path.replace('mqtt.', ''); });
    if (bad || password === null) return res.json({ ok: false, error: bad === 'host' ? 'host' : 'invalid' });
    res.json(await testMqtt(b, password));
  }));
  r.put('/mqtt/password', (req, res) => {
    const b = body(req);
    const password = passwordIn(b.password);
    if (password === null) return res.status(400).json({ error: 'invalid' });
    setMqttPassword(password, { host: String(b.host ?? '').trim(), port: b.port, tls: b.tls === true, user: String(b.user ?? '').trim() }, { req });
    res.json(mqttStatus());
  });

  r.get('/eink', wrap(async (req, res) => res.json(await einkStatus())));
  r.post('/eink/:screenId/key', wrap(async (req, res) => {
    if (!newEinkKey(String(req.params.screenId), { req })) return res.status(404).json({ error: 'not found' });
    res.json(await einkStatus());
  }));
  r.delete('/eink/:screenId/key', wrap(async (req, res) => {
    if (!removeEinkKey(String(req.params.screenId), { req })) return res.status(404).json({ error: 'not found' });
    res.json(await einkStatus());
  }));
  r.get('/eink/:screenId/image', wrap(einkPreview));
  return r;
}

/** Tests. */
export function _resetSourceRoutes() { tests = []; }
