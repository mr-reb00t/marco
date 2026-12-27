// Types for timetableCore.js (Horario del cole).
import type { SchoolLesson, SchoolSubject } from '../../web/shared/types';
export const MAX_SUBJECTS: number;
export const MAX_LESSONS: number;
export const MAX_HOLIDAYS: number;
export const BRING_AT: string;
export const SUBJECT_COLORS: string[];
export function weekdayOf(date: string): number;
type Kid = { days: Record<string, SchoolLesson[]> };
export function lessonsOn(kid: Kid | undefined, date: string, off?: Record<string, string>): SchoolLesson[];
export function bringOn(kid: Kid | undefined, date: string, subjects: SchoolSubject[], off?: Record<string, string>): { text: string; emoji: string }[];
