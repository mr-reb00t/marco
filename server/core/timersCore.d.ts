import type { KitchenTimer, TimerOp, TimersState } from '../../web/shared/types';
export const TIMERS_MAX: number;
export const TIMER_MIN_MS: number;
export const TIMER_MAX_MS: number;
export const TIMER_NAME_MAX: number;
export const TIMER_PRESETS: readonly number[];
export const RING_MS: number;
export const TIMER_OPS_MAX: number;
export const TIMER_ID_RE: RegExp;
export interface StoredTimer { id: string; name: string; ms: number; endsAt: number | null; left: number | null; by: string; at: number }
export interface TimersStore { rev: number; items: StoredTimer[]; seen: string[] }
export function cleanTimerName(v: unknown): string;
export function sanitizeTimers(raw: unknown): TimersStore;
export function pruneTimers(state: TimersStore, now: number): TimersStore;
export function shiftTimers(state: TimersStore, drift: number): TimersStore;
export function timerLeft(t: Pick<StoredTimer, 'left' | 'endsAt'>, now: number): number;
export function applyTimerOps(state: TimersStore, ops: TimerOp[], o: { now: number; by?: string }): { state: TimersStore; results: ({ ok: true } | { error: string })[]; log: { op: string; timer: StoredTimer }[] };
export function timersView(state: TimersStore, now: number, o?: { names?: boolean }): TimersState & { items: KitchenTimer[] };
