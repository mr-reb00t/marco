// Types for careCore.js (imported by the display and the admin).
import type { CareShift, CareSweepMode, ScreenCare } from '../../web/shared/types';

type Err = (path: string, message: string) => void;

export declare const CARE_SHIFTS: readonly CareShift[];
export declare const CARE_SHIFT_PX: Readonly<Record<Exclude<CareShift, 'off'>, number>>;
export declare const CARE_SHIFT_MS: number;
export declare const CARE_SWEEP_MODES: readonly CareSweepMode[];
export declare const CARE_SWEEP_HOURS: readonly (2 | 4 | 6 | 12)[];
export declare const CARE_SWEEP_MIN_SEC: number;
export declare const CARE_SWEEP_MAX_SEC: number;
export declare const CARE_SWEEP_COLORS: readonly string[];
export declare const CARE_SWEEP_STEP_MS: number;
export declare const CARE_DEFAULTS: {
  readonly shift: CareShift;
  readonly sweep: { readonly mode: CareSweepMode; readonly at: string; readonly hours: 2 | 4 | 6 | 12; readonly seconds: number };
  readonly blackout: { readonly on: boolean; readonly from: string; readonly to: string };
  readonly dimStatic: boolean;
};
export declare const SHIFT_PATH: readonly (readonly [number, number])[];
export declare function hmMinutes(s: unknown): number;
export declare function sanitizeCare(raw: unknown, err?: Err, path?: string): ScreenCare | undefined;
export declare function inWindow(from: string, to: string, n: number): boolean;
export declare function blackoutAt(care: ScreenCare | null | undefined, n: number): boolean;
export declare function sweepDueAt(care: ScreenCare | null | undefined, n: number): boolean;
export declare function sweepMs(seconds: number | undefined): number;
export declare function sweepColorAt(ms: number): string;
export declare function minuteOfDay(ms: number, tz: string): number;
export declare function shiftMaxPx(level: CareShift | undefined, w: number, h: number): number;
export declare function shiftOffset(level: CareShift | undefined, ms: number, w: number, h: number, intervalMs?: number): { x: number; y: number };
