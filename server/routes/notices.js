// Admin side of the weather warnings, the reminders and the watch (docs/API.md "Notices"). Mounted at /api/admin
// (session required):
//   GET  /notices/warnings               → where the warnings come from, for which area, what is in force
//   GET  /notices/areas?country=ES       → { country, countries, auto, areas } for the area picker
//   GET  /notices/status                 → { leave, watch } what Marco knows of the screens, where messages go
//   PUT  /notices/webhook { url }        → { set, host, secret? } the secret is only answered here, once per address
//   POST /notices/test { what, … }       → a sample on the screens or by the ways of the watch
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { logActivity } from '../activity.js';
import { resolveScreenList } from '../displays.js';
import { noticeText, requestLang } from '../core/lib/i18n.js';
import { METEOALARM_FEEDS } from '../core/warningPlaces.js';
import { warningTitle, warningWhen } from '../core/noticeWords.js';
import { defaultScreen } from '../core/screens.js';
import { HA_NOTICE_MODES } from '../core/noticesCore.js';
import { warningAreas, warningsStatus } from '../warnings.js';
import { leaveStatus, testReminder } from '../reminders.js';
import { saveWebhook, testWatch, watchStatus } from '../watch.js';
import { say } from '../noticeState.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
/** Tests by the owner: this many a minute (each may reach a webhook). */
const TESTS_PER_MIN = 10;
let tests = [];

export function noticesAdminRouter() {
  const r = Router();
  r.use('/notices', requireAuth, (req, res, next) => { res.set('cache-control', 'no-store'); next(); });

  r.get('/notices/warnings', wrap(async (req, res) => res.json(await warningsStatus(requestLang(req)))));

  r.get('/notices/areas', wrap(async (req, res) => {
    const cc = typeof req.query.country === 'string' ? req.query.country : '';
    if (cc && cc !== 'PT' && cc !== 'US' && !METEOALARM_FEEDS[cc]) return res.status(400).json({ error: 'invalid_country' });
    res.json(await warningAreas(cc));
  }));

  r.get('/notices/status', (req, res) => res.json({ leave: leaveStatus(), watch: watchStatus() }));

  r.put('/notices/webhook', (req, res) => {
    const out = saveWebhook(req.body?.url);
    if (out.error) return res.status(400).json({ error: out.error });
    logActivity('watch.webhook', { req, data: { set: out.set, ...(out.host ? { host: out.host } : {}) } });
    res.json(out);
  });

  r.post('/notices/test', wrap(async (req, res) => {
    const now = Date.now();
    tests = tests.filter((t) => now - t < 60_000);
    if (tests.length >= TESTS_PER_MIN) return res.status(429).json({ error: 'rate_limited' });
    tests.push(now);
    const cfg = getConfig();
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const scr = resolveScreenList(cfg, b.screenIds ?? []);
    if (scr.error) return res.status(400).json({ error: scr.error });
    if (b.what === 'reminder') return res.json({ delivered: testReminder(scr.ids, noticeText('test', defaultScreen(cfg).screen.language)) });
    if (b.what === 'warning') {
      const w = { source: 'meteoalarm', type: 'wind', level: 'orange', from: new Date(now - 60_000).toISOString(), to: new Date(now + 6 * 3600_000).toISOString() };
      const delivered = say({
        screenIds: scr.ids, kind: 'weather', by: 'weather',
        make: (lang, format24) => ({
          title: warningTitle(w, lang), body: `${warningWhen(w, { now, tz: cfg.datetime.timezone, lang, format24 })} · ${noticeText('test', lang)}`,
          emoji: '⚠️', style: 'warning', durationSec: 20, sound: b.sound === true,
        }),
      });
      return res.json({ delivered });
    }
    if (b.what === 'watch') {
      const ha = HA_NOTICE_MODES.includes(b.ha) ? b.ha : 'off';
      return res.json(await testWatch({ announce: b.announce === true, announceScreenIds: scr.ids, webhook: b.webhook === true, ha }));
    }
    res.status(400).json({ error: 'what must be warning, reminder or watch' });
  }));
  return r;
}
