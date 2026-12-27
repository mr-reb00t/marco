// Long lists of other servers read a few entries at a time, so what they take in memory does not grow with their length: a
// CalDAV or WebDAV answer (the <response> elements of a <multistatus>) and an array of objects in a JSON answer. Both take
// the text as it comes, in pieces cut anywhere. Pure.

/** Text around the entries: the beginning and the end of the answer, nothing more. */
const AROUND = 64 * 1024;
/** Entries are handed on together once they are this long. */
const BATCH = 128 * 1024;
/** No tag looked for here is longer. */
const TAG = 100;
const OPEN = /<(?:[\w.-]{1,40}:)?response[\s>]/;
const CLOSE = /<\/(?:[\w.-]{1,40}:)?response\s{0,20}>/;

const tooLarge = () => new Error('Response too large');

/**
 * `each(xml, n)` gets a multistatus of some <response> elements at a time (namespace prefixes stay, undeclared). One longer
 * than `most` characters is left out and counted in `skipped`. `end()` returns the answer without its entries, to tell
 * whether it was one. `push` throws when there is too much text around them.
 */
export function multistatusPieces(each, most) {
  let around = '';
  let inside = false;
  let rest = ''; // what may be the beginning of a tag
  let parts = [];
  let length = 0;
  let ready = [];
  let readyLength = 0;
  const flush = () => {
    if (!ready.length) return;
    const xml = `<multistatus>${ready.join('')}</multistatus>`;
    ready = [];
    readyLength = 0;
    each(xml);
  };
  const keep = (s) => {
    length += s.length;
    if (length <= most) parts.push(s);
    else parts = [];
  };
  const out = {
    skipped: 0,
    push(text) {
      let s = rest + text;
      rest = '';
      for (;;) {
        const m = (inside ? CLOSE : OPEN).exec(s);
        const cut = m ? m.index + (inside ? m[0].length : 0) : Math.max(0, s.length - TAG);
        const before = s.slice(0, cut);
        s = s.slice(cut);
        if (inside) keep(before);
        else {
          // (the line breaks between thousands of entries count for nothing)
          if (/\S/.test(before)) around += before;
          else if (before && !/\s$/.test(around)) around += ' ';
          if (around.length > AROUND) throw tooLarge();
        }
        if (!m) break;
        if (inside) {
          if (length > most) out.skipped++;
          else {
            ready.push(parts.join(''));
            readyLength += length;
            if (readyLength >= BATCH) flush();
          }
          parts = [];
          length = 0;
        }
        inside = !inside;
      }
      rest = s;
    },
    end() {
      flush();
      return inside ? around : around + rest;
    },
  };
  return out;
}

/**
 * `each(value)` gets every object of the array that begins where `begin` ends (a RegExp, of text no longer than 1000
 * characters), one by one; true when it wants no more, and then `push` says so too. One longer than `most` characters, or
 * that is not JSON, is left out. `found()`: there was such an array; `around()`: what `begin` matched
 * and the text after the array.
 */
export function jsonArrayPieces(begin, each, most) {
  let state = 'before';
  let intro = '';
  let rest = '';
  let parts = [];
  let length = 0;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  const keep = (s) => {
    length += s.length;
    if (length <= most) parts.push(s);
    else parts = [];
  };
  const finish = () => {
    let value = null;
    if (length <= most) { try { value = JSON.parse(parts.join('')); } catch { /* left out */ } }
    parts = [];
    length = 0;
    return value !== null && each(value) === true;
  };
  return {
    found: () => state !== 'before',
    around: () => intro + (state === 'after' ? rest : ''),
    push(text) {
      let s = text;
      if (state === 'before') {
        s = rest + text;
        const m = begin.exec(s);
        if (!m) { rest = s.slice(-1000); return false; }
        rest = '';
        intro = m[0];
        s = s.slice(m.index + m[0].length);
        state = 'in';
      }
      if (state === 'after') {
        if (rest.length < AROUND) rest += s;
        return false;
      }
      let from = depth ? 0 : -1;
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (quoted) {
          if (escaped) escaped = false;
          else if (c === 92) escaped = true; // backslash
          else if (c === 34) quoted = false;
        } else if (c === 34) quoted = true;
        else if (c === 123 || c === 91) { if (!depth++) from = i; } // { [
        else if (c === 125 || c === 93) { // } ]
          if (!depth) {
            state = 'after';
            rest = s.slice(i + 1);
            return false;
          }
          if (!--depth) {
            keep(s.slice(from, i + 1));
            from = -1;
            if (finish()) return true;
          }
        }
      }
      if (from >= 0) keep(s.slice(from));
      return false;
    },
  };
}
