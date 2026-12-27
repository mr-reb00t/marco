// Types for notesCore.js (the Nota card).
import type { NoteStroke } from '../../web/shared/types';
export const MAX_NOTES: number;
export const NOTE_TEXT_MAX: number;
export const NOTE_NAME_MAX: number;
export const NOTE_UNITS: number;
export const NOTE_COLORS: string[];
export const NOTE_WIDTHS: number[];
export const MAX_STROKES: number;
export const MAX_STROKE_CHARS: number;
export const NOTE_ID_RE: RegExp;
export function packPoints(pts: number[]): string;
export function unpackPoints(text: unknown): number[] | null;
type Sheet = { w: number; h: number; strokes: NoteStroke[]; rev: number };
export function drawOnNote<T extends Sheet>(note: T, op: unknown, at?: string): { note: T; id?: string; error?: undefined } | { error: 'bad_op' | 'stale' | 'full'; note?: undefined; id?: undefined };
