// The words of the weather warnings and the reminders, and their levels and types: what the display, the server and the
// admin share. Pure and small on purpose: the display loads it (the parsers are in warningsCore.js).
import { noticeText } from './lib/i18n.js';
import { zonedParts } from './lib/tz.js';

/** Lowest first. */
export const WARNING_LEVELS = Object.freeze(['yellow', 'orange', 'red']);
export const WARNING_TYPES = Object.freeze(['wind', 'rain', 'thunder', 'snow', 'fog', 'heat', 'cold', 'coastal', 'flood', 'fire', 'avalanche', 'other']);
export const levelRank = (l) => WARNING_LEVELS.indexOf(l) + 1;

/** "17:10" or "5:10 PM" in `tz`. */
export function clockText(ms, tz, format24 = true) {
  const p = zonedParts(new Date(ms), tz);
  const mm = String(p.mi).padStart(2, '0');
  return format24 ? `${String(p.h).padStart(2, '0')}:${mm}` : `${p.h % 12 === 0 ? 12 : p.h % 12}:${mm} ${p.h < 12 ? 'AM' : 'PM'}`;
}

const LOCALES = { es: 'es-ES', en: 'en-GB', pt: 'pt-PT', nl: 'nl-NL', da: 'da-DK', pl: 'pl-PL', de: 'de-DE', ca: 'ca-ES', fr: 'fr-FR', it: 'it-IT' };
/** The time, with the short weekday when it is not today: "18:00", "mar 18:00". */
export function whenText(ms, now, tz, lang, format24 = true) {
  const day = (t) => { const p = zonedParts(new Date(t), tz); return `${p.y}-${p.m}-${p.d}`; };
  const t = clockText(ms, tz, format24);
  if (day(ms) === day(now)) return t;
  return `${new Intl.DateTimeFormat(LOCALES[lang] ?? 'en-GB', { weekday: 'short', timeZone: tz }).format(new Date(ms))} ${t}`;
}

/**
 * A warning's name on screen. IPMA and MeteoAlarm warn by colour and type ("Aviso naranja: viento"); NWS has no
 * colours, so its warnings keep the name it gives them ("High Wind Warning").
 */
export function warningTitle(w, lang, { source = w.source, worse = false } = {}) {
  if (source === 'nws' && w.event) return w.event;
  return noticeText(worse ? 'warning_worse' : 'warning', lang, { level: noticeText(`level_${w.level}`, lang), type: noticeText(`type_${w.type}`, lang) });
}

/** "Hasta las 18:00" for one in force, "Desde las 22:00" for one to come. */
export function warningWhen(w, { now, tz, lang, format24 = true }) {
  const coming = Date.parse(w.from) > now;
  const time = whenText(Date.parse(coming ? w.from : w.to), now, tz, lang, format24);
  return noticeText(`${coming ? 'from' : 'until'}${/^[\d]/.test(time) ? '' : '_day'}`, lang, { time });
}

// ---- words --------------------------------------------------------------------------------------------------------

/**
 * What a reminder says at `now`: { title, body }. `event` = { title, at, leaveAt?, tripMin?, traffic? }. The display works
 * it out again every minute, so "En 15 minutos" becomes "En 10 minutos" while it is on screen.
 */
export function reminderWords(event, now, { lang, tz, format24 = true }) {
  const at = Date.parse(event.at);
  const time = clockText(at, tz, format24);
  if (event.leaveAt) {
    const leave = Date.parse(event.leaveAt);
    const trip = noticeText(event.traffic ? 'leave_traffic' : 'leave_trip', lang, { n: event.tripMin });
    return {
      title: leave <= now ? noticeText('leave_now', lang) : noticeText('leave_at', lang, { time: clockText(leave, tz, format24) }),
      body: `${noticeText('leave_for', lang, { title: event.title, time })} · ${trip}`,
    };
  }
  // (a few seconds over a whole minute are that minute: the clocks of a screen and the server differ a little)
  const min = Math.ceil((at - now) / 60_000 - 0.1);
  const v = { title: event.title };
  const title = min <= 0 ? noticeText('remind_now', lang, v)
    : min === 1 ? noticeText('remind_minute', lang, v)
      : min < 60 || (min < 120 && min % 60) ? noticeText('remind_minutes', lang, { ...v, n: min })
        : min < 18 * 60 ? (Math.round(min / 60) === 1 ? noticeText('remind_hour', lang, v) : noticeText('remind_hours', lang, { ...v, n: Math.round(min / 60) }))
          : noticeText('remind_day', lang, v);
  return { title, body: time };
}
