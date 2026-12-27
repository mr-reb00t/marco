// The options that make a screen easier to read, and the options of the Simple day layout. Every one is off by default
// and stored only when on, so a screen saved before them keeps the look (and the config) it had.

/** Per-screen switches of `screen` (web/display/legible.ts): solid high contrast, easier reading, less motion. */
export const LEGIBLE_FLAGS = Object.freeze(['highContrast', 'easyReading', 'lessMotion']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The switches of a screen that are on, to spread over its `screen` block. */
export function sanitizeLegible(raw, err = () => {}, path = 'screen') {
  const out = {};
  for (const k of LEGIBLE_FLAGS) {
    const v = raw?.[k];
    if (v === undefined || v === null || v === false) continue;
    if (v === true) out[k] = true;
    else err(`${path}.${k}`, 'must be true or false');
  }
  return out;
}

/**
 * layout.simpleDay: `face` (a clock face next to the time), `later` (up to three more things of today) and `forId`
 * (the family member the screen is for, whose own events need no name). Null when everything is at its default.
 * `memberIds`: the family's ids; a member that is gone is dropped quietly.
 */
export function sanitizeSimpleDay(raw, err = () => {}, path = 'layout.simpleDay', memberIds = []) {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return null;
  }
  const out = {};
  for (const k of ['face', 'later']) {
    const v = raw[k];
    if (v === true) out[k] = true;
    else if (v !== undefined && v !== null && v !== false) err(`${path}.${k}`, 'must be true or false');
  }
  if (typeof raw.forId === 'string' && raw.forId && [...memberIds].includes(raw.forId)) out.forId = raw.forId;
  return Object.keys(out).length ? out : null;
}
