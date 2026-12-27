// The private iCal link of Marco's own calendar (B6): /ical/ic_….ics, for the calendar app of a phone. What is in it is
// core/icsFeed.js; this file keeps the link and answers it.
//
// secrets.calendarFeed: { key, createdAt, include: { events, birthdays, meals } }. The key is kept as it is, like the
// family link and the private links of the screens, so the admin can show and copy it again. Regenerating it stops the
// old one at once. Wrong keys count against the address that tries them. Privacy mode is about screens in sight of
// visitors: it does not change what the owner's own phone gets.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig, getSecrets, paths, updateSecrets, writeFileAtomic } from './store.js';
import { logActivity, logActivityThrottled } from './activity.js';
import { clientBucket, publicOrigin } from './lib/net.js';
import { hash } from './lib/text.js';
import { lanAddresses } from './setup.js';
import { mealieMeals } from './mealie.js';
import { householdLang } from './core/familyAccessCore.js';
import { FEED_KEY_RE, feedEntries, feedInclude, feedText } from './core/icsFeed.js';
import { localDate } from './core/lib/tz.js';

export const BAD_LIMIT = 20;
export const BAD_WINDOW_MS = 10 * 60_000;
/** A calendar app asks a few times a day; a minute of this many is a mistake or worse. */
export const READS_PER_MIN = 60;

const stored = () => { const f = getSecrets().calendarFeed; return f && FEED_KEY_RE.test(f.key || '') ? f : null; };

/** CalendarFeedInfo for the admin. */
export function feedInfo() {
  const f = stored();
  const { family } = getConfig();
  return {
    path: f ? `/ical/${f.key}.ics` : null, createdAt: f?.createdAt ?? null, include: feedInclude(f?.include),
    mealsOn: Boolean(family?.enabled && family.meals?.enabled), lanAddresses: lanAddresses(), publicUrl: publicOrigin(),
  };
}

/** Makes the link, or a new one in its place. */
export function rotateFeed({ req } = {}) {
  const had = stored();
  updateSecrets((s) => { s.calendarFeed = { key: `ic_${crypto.randomBytes(32).toString('base64url')}`, createdAt: new Date().toISOString(), include: feedInclude(had?.include) }; });
  logActivity('calendar.feed', { req, level: 'warn', data: { action: had ? 'regenerated' : 'created' } });
  return feedInfo();
}

/** What goes in. Null without a link. */
export function setFeedInclude(include) {
  if (!stored()) return null;
  updateSecrets((s) => { s.calendarFeed.include = feedInclude(include); });
  return feedInfo();
}

export function revokeFeed({ req } = {}) {
  if (!stored()) return false;
  updateSecrets((s) => { delete s.calendarFeed; });
  logActivity('calendar.feed', { req, level: 'warn', data: { action: 'revoked' } });
  return true;
}

// ---------------------------------------------------------------- the file

/** uid → { sig, at, seq }: when each entry last changed, kept in the cache folder so a restart does not touch them all. */
const stampFile = () => path.join(paths.cache, 'feed-stamps.json');
let stamps = null;
let stampsFrom = '';
function loadStamps() {
  if (stamps && stampsFrom === paths.cache) return;
  stampsFrom = paths.cache;
  try {
    stamps = new Map(Object.entries(JSON.parse(fs.readFileSync(stampFile(), 'utf8'))));
  } catch {
    stamps = new Map();
  }
}

let built = null;
/** { text, etag, at } of the file now; made again only when something in it changed. */
function build(include) {
  const cfg = getConfig();
  const tz = cfg.datetime.timezone;
  const now = new Date();
  const today = localDate(now, tz);
  const lang = householdLang(cfg);
  const mealOverlay = include.meals ? mealieMeals() : null;
  const key = hash([paths.cache, cfg.revision, today, lang, include, mealOverlay ?? null]);
  if (built?.key === key) return built;
  loadStamps();
  const next = new Map();
  let changed = false;
  const stampOf = (uid, sig) => {
    const h = hash(sig);
    const old = stamps.get(uid);
    if (old?.sig !== h) changed = true;
    const s = old?.sig === h ? old : { sig: h, at: now.toISOString(), seq: old ? old.seq + 1 : 0 };
    next.set(uid, s);
    return { at: new Date(s.at), seq: s.seq };
  };
  const text = feedText(feedEntries(cfg, { include, today, lang, mealOverlay }), { name: cfg.localEvents.name || 'Marco', tz, stampOf, now });
  if (changed || next.size !== stamps.size) {
    try { writeFileAtomic(stampFile(), JSON.stringify(Object.fromEntries(next))); } catch (err) { console.warn('[feed]', err.message); }
  }
  stamps = next;
  built = { key, text, etag: `"${hash(text, 32)}"` };
  return built;
}

const hits = { bad: new Map(), ok: new Map() };
function count(map, key, ms, limit, now = Date.now()) {
  const l = (map.get(key) ?? []).filter((x) => now - x < ms);
  if (l.length >= limit) return false;
  map.set(key, [...l, now]);
  if (map.size > 2000) for (const [k, v] of map) if (now - v.at(-1) >= ms) map.delete(k);
  return true;
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

/** GET /ical/:file (app.js): the calendar, 304 when the app has it already, 404 for a wrong or old link. */
export function feedHandler(req, res) {
  res.set('x-robots-tag', 'noindex, nofollow');
  const f = stored();
  const given = String(req.params.file || '').replace(/\.ics$/, '');
  // compared even without a link, so the answer takes the same time
  const ok = crypto.timingSafeEqual(sha(f?.key ?? 'none'), sha(given)) && Boolean(f);
  const who = clientBucket(req);
  if (!(ok ? count(hits.ok, who, 60_000, READS_PER_MIN) : count(hits.bad, who, BAD_WINDOW_MS, BAD_LIMIT))) {
    res.set('retry-after', '60');
    return res.status(429).type('text/plain').send('Too many requests');
  }
  if (!ok) {
    logActivityThrottled('calendar.feed', who, { everyMs: BAD_WINDOW_MS, perMinute: 5 }, { req, actor: 'anonymous', level: 'warn', data: { action: 'rejected' } });
    return res.status(404).type('text/plain').send('Not found');
  }
  const { text, etag } = build(feedInclude(f.include));
  res.set({ 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="marco.ics"', 'cache-control': 'private, no-cache', etag });
  // compared here: Express never answers 304 to an app that also sends "Cache-Control: no-cache"
  if (String(req.get('if-none-match') || '').split(',').some((x) => x.trim().replace(/^W\//, '') === etag)) return res.status(304).end();
  res.send(text);
}

/** Tests only. */
export function _resetFeed() {
  stamps = null;
  built = null;
  hits.bad.clear();
  hits.ok.clear();
}
