// Types for binsCore.js (the Basura y reciclaje card).
import type { BinsConfig } from '../../web/shared/types';
export const MAX_BINS: number;
export const MAX_BIN_WORDS: number;
export const MAX_BIN_EVERY: number;
export const BIN_WHEN: BinsConfig['when'][];
export const BIN_COLORS: string[];
export const BIN_DAYS_AHEAD: number;
export type ComingBins = { date: string; ids: string[]; in: number; say: 'tonight' | 'today' | 'tomorrow' | 'day' };
export function binDates(bins: BinsConfig | null | undefined, from: string, days?: number, events?: { sourceId: string; title: string; start: string; end: string; allDay: boolean }[]): { date: string; ids: string[] }[];
export function comingBins(when: BinsConfig['when'], dates: { date: string; ids: string[] }[], today: string, hhmm: string): ComingBins[];
