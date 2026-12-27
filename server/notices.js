// Runs the weather warnings, the reminders and the watch (config.notices, core/noticesCore.js): a look every minute, and
// one at the exact time of the next reminder. Each part does nothing while it is off.
import { events as storeEvents } from './store.js';
import { tickWarnings } from './warnings.js';
import { tickReminders } from './reminders.js';
import { tickWatch } from './watch.js';
import { flushNotices } from './noticeState.js';

const EVERY_MS = 60_000;
let timer = null;
let running = false;
let started = false;
let nextWatch = 0;

async function tick() {
  if (running || !started) return;
  running = true;
  let next = null;
  const now = Date.now();
  const part = (name, p) => Promise.resolve(p).catch((err) => { console.warn(`[notices] ${name}:`, err.message); return null; });
  // the warnings and the messages of the watch wait for the network: they never hold up a reminder
  if (now >= nextWatch) {
    nextWatch = now + EVERY_MS - 1000;
    void part('warnings', (async () => tickWarnings())());
    void part('watch', (async () => tickWatch())());
  }
  next = await part('reminders', tickReminders());
  running = false;
  arm(Math.max(500, Math.min(EVERY_MS, (next ?? Infinity) - Date.now() + 200)));
}

function arm(ms) {
  if (!started) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(tick, ms);
  timer.unref?.();
}

const onConfig = () => arm(1500);

export function startNotices() {
  if (started) return;
  started = true;
  storeEvents.on('config', onConfig);
  // the displays need a moment to connect again after a restart
  arm(5000);
}

export function stopNotices() {
  started = false;
  storeEvents.off('config', onConfig);
  if (timer) clearTimeout(timer);
  timer = null;
  flushNotices();
}
