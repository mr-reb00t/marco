// The Moon (the Luna card): how much of it is lit, how far it is in its cycle, and when the next new, full and
// quarter moons are. Pure arithmetic after Jean Meeus, "Astronomical Algorithms" (chapters 48 and 49): phases within a
// couple of minutes and the lit part within about 1 %, for this century. No network and no tables.
import { localDate } from './lib/tz.js';

const RAD = Math.PI / 180;
const DAY = 86_400_000;
const sin = (deg) => Math.sin(deg * RAD);
const cos = (deg) => Math.cos(deg * RAD);
/** Terrestrial time runs ahead of UTC by this much (about 69 s in these decades). */
const DELTA_T = 69_000;
const jdOf = (ms) => (ms + DELTA_T) / DAY + 2440587.5;
const msOf = (jd) => (jd - 2440587.5) * DAY - DELTA_T;
/** Mean length of a cycle, new moon to new moon, in days. */
export const SYNODIC_DAYS = 29.530588861;

/** Where the Moon is in its cycle, in degrees: 0 new, 90 first quarter, 180 full, 270 last quarter. */
function elongation(ms) {
  const T = (jdOf(ms) - 2451545) / 36525;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T;
  const Mm = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T;
  const e = D + 6.289 * sin(Mm) - 2.1 * sin(M) + 1.274 * sin(2 * D - Mm) + 0.658 * sin(2 * D) + 0.214 * sin(2 * Mm) + 0.11 * sin(D);
  return ((e % 360) + 360) % 360;
}

/** The instant (ms) of phase `q` (0 new, 1 first quarter, 2 full, 3 last quarter) of lunation `n` (0: January 2000). */
function phaseMs(n, q) {
  const k = n + q / 4;
  const T = k / 1236.85;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T;
  const Mm = 201.5643 + 385.81693528 * k + 0.0107582 * T * T;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T;
  const O = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
  let jd = 2451550.09766 + SYNODIC_DAYS * k + 0.00015437 * T * T;
  if (q % 2 === 0) {
    const full = q === 2;
    jd += (full ? -0.40614 : -0.4072) * sin(Mm) + (full ? 0.17302 : 0.17241) * E * sin(M) + (full ? 0.01614 : 0.01608) * sin(2 * Mm)
      + (full ? 0.01043 : 0.01039) * sin(2 * F) + (full ? 0.00734 : 0.00739) * E * sin(Mm - M) - (full ? 0.00515 : 0.00514) * E * sin(Mm + M)
      + (full ? 0.00209 : 0.00208) * E * E * sin(2 * M) - 0.00111 * sin(Mm - 2 * F) - 0.00057 * sin(Mm + 2 * F) + 0.00056 * E * sin(2 * Mm + M)
      - 0.00042 * sin(3 * Mm) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mm - M) - 0.00017 * sin(O);
  } else {
    jd += -0.62801 * sin(Mm) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mm + M) + 0.00862 * sin(2 * Mm) + 0.00804 * sin(2 * F)
      + 0.00454 * E * sin(Mm - M) + 0.00204 * E * E * sin(2 * M) - 0.0018 * sin(Mm - 2 * F) - 0.0007 * sin(Mm + 2 * F) - 0.0004 * sin(3 * Mm)
      - 0.00034 * E * sin(2 * Mm - M) + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F) - 0.00028 * E * E * sin(Mm + 2 * M)
      + 0.00027 * E * sin(2 * Mm + M) - 0.00017 * sin(O);
    const W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mm) - 0.00002 * cos(Mm - M) + 0.00002 * cos(Mm + M) + 0.00002 * cos(2 * F);
    jd += q === 1 ? W : -W;
  }
  // the largest of the planets' small pushes
  jd += 0.000325 * sin(299.77 + 0.107408 * k - 0.009173 * T * T) + 0.000165 * sin(251.88 + 0.016321 * k) + 0.000164 * sin(251.83 + 26.651886 * k);
  return msOf(jd);
}

/** The phases in order, by quarter. */
export const MOON_QUARTERS = ['new', 'firstQuarter', 'full', 'lastQuarter'];
/** The names between two quarters. */
const BETWEEN = ['waxingCrescent', 'waxingGibbous', 'waningGibbous', 'waningCrescent'];

/** The first new (`q` 0), first quarter (1), full (2) or last quarter (3) moon after `now` (a Date). */
export function nextMoonPhase(now, q) {
  const ms = now.getTime();
  let n = Math.floor((jdOf(ms) - 2451550.09766) / SYNODIC_DAYS) - 1;
  for (;;) {
    const at = phaseMs(n, q);
    if (at > ms) return new Date(at);
    n++;
  }
}

/**
 * The Moon at `now` (a Date): `phase` 0 to 1 through its cycle (0 new, 0.5 full), `lit` 0 to 1 how much of the disc is
 * lit, and `name`. The day a new, full or quarter moon falls on in `tz` has that name all day; the days between are
 * the crescents and gibbous moons. `newAt`, `fullAt`: the next ones (the one of today until its day ends).
 */
export function moonAt(now, tz = 'UTC') {
  const deg = elongation(now.getTime());
  const today = localDate(now, tz);
  const start = new Date(now.getTime() - 26 * 3600_000);
  let name = '';
  const on = (q) => {
    // from a day and a bit before, so a phase earlier today is found too
    let at = nextMoonPhase(start, q);
    if (localDate(at, tz) < today) at = nextMoonPhase(now, q);
    if (localDate(at, tz) === today) name = MOON_QUARTERS[q];
    return at;
  };
  const [newAt, , fullAt] = [0, 1, 2, 3].map(on);
  return { phase: deg / 360, lit: (1 - cos(deg)) / 2, name: name || BETWEEN[Math.floor(deg / 90) % 4], newAt, fullAt };
}

/**
 * The outline of the lit part of a disc of radius `r` centred on 0,0, as an SVG path. In the northern hemisphere a
 * growing moon is lit on the right; in the southern one (`south`) on the left.
 */
export function moonPath(phase, r = 50, south = false) {
  const p = ((phase % 1) + 1) % 1;
  const waxing = p < 0.5;
  const c = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(c) * r;
  const right = waxing !== south;
  const f = (n) => String(Math.round(n * 100) / 100);
  // the lit limb from top to bottom, then back up along the line between light and shadow
  const limb = `A${f(r)} ${f(r)} 0 0 ${right ? 1 : 0} 0 ${f(r)}`;
  const crescent = c > 0;
  const back = `A${f(rx)} ${f(r)} 0 0 ${right === crescent ? 0 : 1} 0 ${f(-r)}`;
  return `M0 ${f(-r)}${limb}${back}Z`;
}
