// Types for moon.js (the Luna card).
export type MoonName = 'new' | 'waxingCrescent' | 'firstQuarter' | 'waxingGibbous' | 'full' | 'waningGibbous' | 'lastQuarter' | 'waningCrescent';
export const SYNODIC_DAYS: number;
export const MOON_QUARTERS: MoonName[];
/** The first new (0), first quarter (1), full (2) or last quarter (3) moon after `now`. */
export function nextMoonPhase(now: Date, q: 0 | 1 | 2 | 3): Date;
export function moonAt(now: Date, tz?: string): { phase: number; lit: number; name: MoonName; newAt: Date; fullAt: Date };
/** The outline of the lit part of a disc of radius `r` on 0,0 (SVG path). */
export function moonPath(phase: number, r?: number, south?: boolean): string;
