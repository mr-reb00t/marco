// A Custom card opened large on a touch screen (#51): the pure part. A card that has more to show than fits gives
// what it shows as a BigView (widgets/canvas/types.ts CanvasAdapter.big): a title, a free text, a big number or a list
// of rows. This draws it as the body of the sheet (calTouch.ts showPanel), every text escaped. No DOM, so the tests
// load it in Node (server/test/display-touch-cards.test.js); widgets/canvas.ts opens it.

/** One row of a card's list, large. */
export interface BigRow {
  /** an emoji (or a short mark) in front */
  em?: string;
  text: string;
  /** a second line, smaller */
  sub?: string;
  /** on the right: a time, a day, a value */
  meta?: string;
  /** the colour of the bar in front, "r g b" */
  color?: string;
  /** done (ticked): struck through, with a check */
  done?: boolean;
  /** gone by (a meal of a day before today): greyed out, not struck through */
  past?: boolean;
  /** a heading between rows (a day, a person) */
  head?: boolean;
  /** how `meta` reads: a rise, a fall, late */
  tone?: 'up' | 'down' | 'late';
  /** a tap on the row opens this (an event, a countdown) */
  open?: () => void;
  /** a subtask (#60): indented this many steps (1 to 4) under the row before it */
  depth?: number;
}

export interface BigView {
  title?: string;
  /** in front of the title */
  em?: string;
  /** a large number or value under the title (a Valor card) */
  big?: string;
  /** free text (a message, an announcement), drawn with its line breaks */
  text?: string;
  rows?: BigRow[];
  /** said when there are no rows (and nothing else) */
  none?: string;
  /**
   * The card leaves part of this out even when nothing looks cut on screen (a row limit, the days of the week it has
   * no room for, one coin at a time): it opens whatever its box shows.
   */
  more?: boolean;
}

const escH = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "r g b" or nothing (a colour that is not three numbers is left out). */
const rgb = (c: string | undefined): string => (c && /^\d{1,3} \d{1,3} \d{1,3}$/.test(c) ? c : '');

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

function rowHtml(r: BigRow, i: number): string {
  if (r.head) {
    return `<div class="cs-bhead"><span>${escH(r.text)}</span>${r.meta ? `<small>${escH(r.meta)}</small>` : ''}</div>`;
  }
  const c = rgb(r.color);
  const d = Math.min(4, Math.max(0, Math.floor(Number(r.depth) || 0)));
  const cls = `cs-row cs-brow${r.done ? ' is-done' : ''}${r.past ? ' is-past' : ''}${r.open ? '' : ' is-still'}${c ? '' : ' no-bar'}${d ? ' todo-sub' : ''}`;
  const inner = `${c ? '<i></i>' : ''}${r.em ? `<span class="em">${escH(r.em)}</span>` : ''}`
    + `<span class="cs-rt">${escH(r.text)}${r.sub ? `<small>${escH(r.sub)}</small>` : ''}</span>`
    + `${r.meta ? `<span class="cs-rm${r.tone ? ` is-${r.tone}` : ''}">${escH(r.meta)}</span>` : ''}`
    + `${r.done ? `<span class="cs-bcheck">${CHECK}</span>` : ''}`;
  const vars = [c ? `--c:${c}` : '', d ? `--td-d:${d}` : ''].filter(Boolean).join(';');
  const style = vars ? ` style="${vars}"` : '';
  return r.open ? `<button type="button" class="${cls}" data-big="${i}"${style}>${inner}</button>` : `<div class="${cls}"${style}>${inner}</div>`;
}

/** The body of the sheet of a card opened large (HTML; every text escaped). */
export function bigSheetHtml(v: BigView): string {
  let html = '<div class="cs-big">';
  const title = (v.title ?? '').trim();
  if (title || v.em) html += `<h2 class="cs-title">${v.em ? `<span class="em">${escH(v.em)}</span>` : ''}<span class="cs-tt">${escH(title)}</span></h2>`;
  if (v.big) html += `<div class="cs-big-num">${escH(v.big)}</div>`;
  if (v.text) html += `<div class="cs-big-text${title ? '' : ' is-main'}">${escH(v.text)}</div>`;
  const rows = v.rows ?? [];
  if (rows.length) html += `<div class="cs-list">${rows.map(rowHtml).join('')}</div>`;
  else if (!v.text && !v.big && v.none) html += `<p class="cs-none">${escH(v.none)}</p>`;
  return `${html}</div>`;
}

/** What a tap inside the sheet opens: the row's `open`, or null. */
export function bigRowOf(v: BigView, idx: string | undefined): BigRow | null {
  const i = Number(idx);
  if (!Number.isInteger(i) || i < 0) return null;
  const r = v.rows?.[i];
  return r && r.open && !r.head ? r : null;
}
