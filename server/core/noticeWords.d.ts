// Types for noticeWords.js (the display and the admin).
import type { Lang, ReminderEvent, WarningLevel, WarningType } from '../../web/shared/types';

export const WARNING_LEVELS: readonly WarningLevel[];
export const WARNING_TYPES: readonly WarningType[];
export function levelRank(l: string | undefined): number;
export function clockText(ms: number, tz: string, format24?: boolean): string;
export function whenText(ms: number, now: number, tz: string, lang: Lang, format24?: boolean): string;
export function warningTitle(w: { type: WarningType; level: WarningLevel; event?: string }, lang: Lang, opts?: { source?: string; worse?: boolean }): string;
export function warningWhen(w: { from: string; to: string }, opts: { now: number; tz: string; lang: Lang; format24?: boolean }): string;
export function reminderWords(event: ReminderEvent, now: number, opts: { lang: Lang; tz: string; format24?: boolean }): { title: string; body: string };
