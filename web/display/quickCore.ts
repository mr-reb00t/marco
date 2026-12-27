// What the quick menu keeps in this browser for this screen (quickMenu.ts): how dimmed it is and its volume, for good or
// until the next morning. Pure, so the tests load it in Node.
/** The darkest the slider goes: a screen nobody can read cannot be put right again. */
export const DIM_MIN = 0.2;
/** "Until the morning" ends at this hour. */
export const MORNING_H = 6;

export interface QuickState {
  /** brightness, DIM_MIN to 1 */
  b: number;
  /** when the dimming ends (epoch ms); null: it stays */
  until: number | null;
  /** volume, 0 to 1; null: the screen's own setting */
  v: number | null;
}
export const QUICK_NONE: QuickState = { b: 1, until: null, v: null };

const num = (x: unknown, lo: number, hi: number): number | null => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null);

export function readQuick(raw: string | null, now: number): QuickState {
  try {
    const m = JSON.parse(raw ?? 'null') as Partial<QuickState> | null;
    if (!m || typeof m !== 'object') return { ...QUICK_NONE };
    const until = num(m.until, 0, Number.MAX_SAFE_INTEGER);
    // (more than a day away: the clock was wrong when it was set)
    const over = until !== null && (until <= now || until > now + 26 * 3600_000);
    return { b: over ? 1 : num(m.b, DIM_MIN, 1) ?? 1, until: over ? null : until, v: num(m.v, 0, 1) };
  } catch {
    return { ...QUICK_NONE };
  }
}

/** The next morning from now, given the household's time of day (minutes). */
export const morningAt = (now: number, minuteOfDay: number): number => now + (((MORNING_H * 60 - minuteOfDay + 1440 - 1) % 1440) + 1) * 60_000;
