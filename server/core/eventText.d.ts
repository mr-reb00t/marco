// Types for eventText.js (web/import/readHere.ts reads a text with it in the browser).
import type { ImportedEvent } from '../../web/shared/types';

export function readEvents(input: string, opts?: { today?: string; lang?: string; monthFirst?: boolean }): { events: ImportedEvent[] };
