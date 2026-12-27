// Notes of calendar events on touch screens (#51): the description an iCal, Google or Microsoft calendar sends, as
// short plain text. Calendars often send HTML (Google, Outlook), and meeting invitations carry a long "how to join"
// block (Teams, Zoom, Google Meet, Webex) that says nothing to a family screen, so it goes from where it starts.
// The result is plain text only: the display writes it escaped and never as HTML or a link. Pure, shared with
// Marco Cloud.

import { dropBlocks } from './lib/text.js';

/** Longest note sent to a screen. */
export const NOTES_MAX = 1000;
/** What is read of a description at most (an invitation can be very long). */
const READ_MAX = 20_000;

const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', middot: '·' };

/** HTML entities as text (the named ones calendars use, and numeric ones). */
function decode(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8}|#39);/gi, (m, k) => {
    const low = k.toLowerCase();
    if (low[0] === '#') {
      const n = low[1] === 'x' ? parseInt(low.slice(2), 16) : parseInt(low.slice(1), 10);
      if (!Number.isFinite(n) || n < 32 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return n === 10 ? '\n' : ' ';
      return String.fromCodePoint(n);
    }
    return NAMED[low] ?? m;
  });
}

/** Calendar HTML as text: line breaks and list items kept, every tag gone. */
function htmlToText(s) {
  const text = dropBlocks(s, /<(script|style|head)\b[^<>]*>/gi, (m) => new RegExp(`</${m[1]}\\s*>`, 'gi'));
  return decode(dropBlocks(text, /<!--/g, () => /-->/g)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|table|ul|ol|blockquote)\s*>/gi, '\n')
    .replace(/<li\b[^<>]*>/gi, '• ')
    .replace(/<\/?[a-z][^<>]*>/gi, ''));
}

const looksHtml = (s) => /<\/?(?:br|p|div|a|b|i|u|span|ul|ol|li|strong|em|html|body|font|table|tr|td|h[1-6])\b[^<>]*>/i.test(s);

/**
 * Where an invitation's joining block starts: a line drawn with _ - = ~ : * (Teams and Google Meet draw one above it),
 * or the line that opens it.
 */
const CUT = [
  /^[\s_\-=~:*#.]{10,}$/,
  /^(?:microsoft\s+teams\b|join\s+(?:the\s+)?(?:microsoft\s+teams|teams|zoom|webex|skype|google\s+meet)\b|join\s+with\s+google\s+meet\b|join\s+zoom\s+meeting\b|join\s+(?:the\s+)?meeting\s+now\b|join\s+on\s+your\s+computer\b|click\s+here\s+to\s+join\b|meeting\s+id\s*:|zoom\s+meeting\s+id\b|one\s+tap\s+mobile\b|dial\s+by\s+your\s+location\b|join\s+by\s+phone\b|do\s+not\s+(?:edit|delete)\s+(?:this|or\s+change)\b|to\s+hide\s+observances\b|invitation\s+from\s+google\s+calendar\b|view\s+your\s+event\s+at\b)/i,
];

/** A web address over 48 characters: its host and "…" (a link is never opened from a screen, only read). */
const shortUrls = (s) => s.replace(/<?\b(https?:\/\/[^\s<>"]+)>?/gi, (m, url) => {
  if (url.length <= 48) return url;
  const host = /^https?:\/\/([^/?#\s]+)/i.exec(url)?.[1] ?? '';
  return host ? `${host}/…` : '';
});

/**
 * A calendar event's description as a note for a screen: plain text, without HTML and without the joining block of a
 * meeting invitation, at most `max` characters (cut at a word, with …). '' when nothing is left.
 */
export function cleanNotes(raw, max = NOTES_MAX) {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).slice(0, READ_MAX).replace(/\r\n?/g, '\n');
  if (looksHtml(s)) s = htmlToText(s);
  // (no control characters, no invisible ones that make an empty line look full)
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‍⁠﻿]/g, '').replace(/[ \t]/g, ' ');
  const lines = s.split('\n');
  const cut = lines.findIndex((l) => CUT.some((re) => re.test(l.trim())));
  s = (cut >= 0 ? lines.slice(0, cut) : lines).map((l) => l.replace(/ {2,}/g, ' ').trimEnd()).join('\n');
  s = shortUrls(s).replace(/\n{3,}/g, '\n\n').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max - 1);
  const sp = head.search(/\s\S*$/);
  return `${(sp > max * 0.6 ? head.slice(0, sp) : head).trimEnd()}…`;
}
