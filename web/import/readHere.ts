// A text read in the page itself, for a server that asks for it (DocumentReader.own: Marco Cloud). The document stays in
// this browser: the server only gets the title, day and time of each event, to say which ones a calendar already has.
import { readEvents } from '../../server/core/eventText.js';
import type { DocumentReader, EventImportFound, EventImportResult } from '../shared/types';

export async function readHere(text: string, own: NonNullable<DocumentReader['own']>, compare: (found: EventImportFound[]) => Promise<EventImportResult>): Promise<EventImportResult> {
  // en-CA writes 2026-10-05
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: own.tz }).format(new Date());
  const { events } = readEvents(text, { today, lang: own.lang, monthFirst: own.monthFirst });
  const dup = new Set(events.length ? (await compare(events.map(({ title, date, startTime }) => ({ title, date, startTime })))).dup : []);
  return { events: events.map((e, i) => (dup.has(i) ? { ...e, dup: true } : e)), with: 'local', dropped: 0 };
}
