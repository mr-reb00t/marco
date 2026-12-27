// Types for shiftsCore.js (Turnos).
import type { FamilyShiftPerson, FamilyShifts, ShiftType } from '../../web/shared/types';
export const MAX_SHIFT_TYPES: number;
export const MAX_PATTERN: number;
export const SHIFT_COLORS: string[];
export const SHIFTS_COLOR: string;
export function shiftCode(type: Pick<ShiftType, 'name' | 'code'>): string;
export function shiftOn(person: FamilyShiftPerson | undefined, date: string): string | null;
export type Tonight<T> = { state: 'home' } | { state: 'away'; type: T } | { state: 'late'; type: T; at: string };
export function homeTonight<T extends { from: string; to: string }>(days: (date: string) => string | null | undefined, typeOf: (id: string | null | undefined) => T | undefined, evening: string): Tonight<T>;
export type { FamilyShifts };
