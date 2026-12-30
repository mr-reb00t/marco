// Personalizado content: the screen message, the to-do list, the news, a photo slideshow of its own, a saved widget
// (config.widgets, drawn by widgets/custom.ts in this card), a pushed value (Valor), the empty spacer, and the
// placeholder card of a widget this screen cannot show. Item text is written with textContent only.
import type { DisplayCanvasItem, DisplayPhotoSource, DisplayValue, Photo, PhotosResponse } from '../../../shared/types';
import { mountCardWeather, type CardWeather } from '../../cardWeather';
import { ctx } from '../../ctx';
import { takenDay } from '../../photoFit';
import { mediaUrl } from '../../identity';
import { noPhotoFade } from '../../pageAway';
import { reducedMotion } from '../../dom';
import { state } from '../../store';
import { renderMessage, renderTodo, todoDue, todoHeadOf, todoItemsOf } from '../extras';
import { fitShopping, isShopping, renderShopping, shoppingGroups } from '../shopping';
import { AISLE_EMOJI, aisleName } from '../../../shared/aisles';
import { qtyLabel } from '../../../../server/core/listsCore.js';
import type { BigRow, BigView } from '../../cardSheetCore';
import { BIG_MAX } from './big';
import { calTouchOn } from '../../calTouch';
import { markEnds, touchScroll } from '../../touchScroll';
import { showPhoto } from '../../photoTouch';
import { clipSig, repeats, startClip, stillUrl, type Clip } from '../../photoClip';
import { containRect, percentRect } from '../../photoFit';
import { swipeArea } from '../../strokes';
import { isTap } from '../../taps';
import { News } from '../news';
import { refreshMarquee } from '../../marquee';
import { photoShown } from '../../offline/answers';
import { ago, fmtNum } from '../ha/haui';
import { bigType, fitWidth, fixedText } from './clock';
import type { AdapterBox, AdapterEnv, CanvasAdapter } from './types';

type Props = Record<string, any>;

// ------------------------------------------------------------------------------------------------ message / to-do
function message(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let box: HTMLElement;
  const render = () => {
    root.classList.toggle('is-left', (env.item().props as Props).align === 'left');
    renderMessage(box, env.cfg());
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-msg');
      box = document.createElement('div');
      box.className = 'msg';
      root.appendChild(box);
      render();
    },
    update: () => render(),
    // a small box (the compact look): the words whole, as large as the box holds them (down to a small size), else on
    // one line that slides to show the rest (the marquee of the titles)
    layout(b) {
      root.classList.remove('is-mline');
      if (root.dataset.mini === undefined) {
        root.style.removeProperty('--mfs');
        return;
      }
      const h = innerH(root, b);
      const tx = root.querySelector<HTMLElement>('.msg-tx');
      const whole = () => root.scrollHeight <= root.clientHeight + 1 && root.scrollWidth <= root.clientWidth + 1 && (!tx || tx.scrollWidth <= tx.clientWidth + 1);
      for (let fs = Math.min(2.6, h / 1.3); fs >= 1.4; fs *= 0.92) {
        root.style.setProperty('--mfs', `${fs.toFixed(2)}rem`);
        if (whole()) return;
      }
      root.classList.add('is-mline');
      root.style.setProperty('--mfs', `${Math.max(1.2, Math.min(2.4, h / 1.35)).toFixed(2)}rem`);
      refreshMarquee();
    },
    data(topic) {
      if (topic === 'config') render();
    },
    empty: () => box.style.display === 'none',
    // the whole message, large (#51)
    big() {
      const m = env.cfg().message;
      return m.enabled && m.text.trim() ? { em: m.emoji || '💬', text: m.text } : null;
    },
    destroy() {
      root.textContent = '';
    },
  };
}

/** The height inside a card body's padding, in rem. */
export function innerH(root: HTMLElement, b: AdapterBox): number {
  const cs = getComputedStyle(root);
  return (root.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0)) / b.rem;
}

function todo(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let box: HTMLElement;
  let shop = false;
  const render = () => {
    const p = env.item().props as Props;
    // only shopping lists: by aisle, in type of its own (shopping.ts), never grown by the card
    shop = isShopping(env.cfg());
    root.classList.toggle('own-fit', shop);
    box.classList.toggle('is-shop', shop);
    if (shop) {
      renderShopping(box, env.cfg(), { showDone: p.showDone !== false });
      touchScroll(box, calTouchOn(env.cfg()));
      return;
    }
    renderTodo(box, env.cfg(), { max: Math.min(12, Math.max(1, Number(p.maxRows) || 6)), showDone: p.showDone !== false });
    // a touch screen (#51): every row, the list scrolls
    touchScroll(box, calTouchOn(env.cfg()));
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-todo');
      box = document.createElement('div');
      box.className = 'todo';
      root.appendChild(box);
      render();
    },
    update: () => render(),
    // a small box (the compact look): smaller rows on one line each, the heading only when there is room, and as many
    // rows as fit whole (the open ones come first)
    layout(b) {
      if (shop) {
        root.classList.remove('no-head');
        fitShopping(box, root, b.rem, { mini: root.dataset.mini !== undefined, scroll: box.classList.contains('t-scroll') });
        return markEnds(box);
      }
      const rows = [...box.querySelectorAll<HTMLElement>('li')];
      for (const li of rows) li.hidden = false;
      root.classList.remove('no-head');
      if (root.dataset.mini === undefined) {
        root.style.removeProperty('--mfs');
        markEnds(box);
        return;
      }
      const h = innerH(root, b);
      root.style.setProperty('--mfs', `${Math.min(1.9, Math.max(1.4, h / 6)).toFixed(2)}rem`);
      root.classList.toggle('no-head', h < 11);
      if (box.classList.contains('t-scroll')) return markEnds(box);
      for (let i = rows.length - 1; i > 0 && root.scrollHeight > root.clientHeight + 1; i--) rows[i].hidden = true;
    },
    data(topic) {
      if (topic === 'config') render();
    },
    empty: () => box.style.display === 'none',
    // every task of the list, large (#51): read only, the ticking stays on the card
    big(): BigView | null {
      const cfg = env.cfg();
      const p = env.item().props as Props;
      if (!cfg.todo?.enabled) return null;
      const items = todoItemsOf(cfg, undefined, { showDone: p.showDone !== false });
      if (!items.length) return null;
      const head = todoHeadOf(cfg);
      if (shop) {
        const row = (i: (typeof items)[number]): BigRow => ({ text: i.text, done: i.done, meta: qtyLabel(i, ctx.lang) || undefined });
        const g = shoppingGroups(items);
        return {
          em: head.icon, title: head.title,
          rows: [...g.open.flatMap((x) => [{ head: true, text: `${AISLE_EMOJI[x.aisle]} ${aisleName(x.aisle, ctx.lang)}` }, ...x.items.map(row)]), ...g.done.map(row)].slice(0, BIG_MAX),
        };
      }
      const max = Math.min(12, Math.max(1, Number(p.maxRows) || 6));
      return {
        em: head.icon,
        title: head.title,
        rows: items.slice(0, BIG_MAX).map((i) => {
          const due = todoDue(i);
          return { text: i.text, done: i.done, em: i.important ? '★' : undefined, meta: due?.label ?? (qtyLabel(i, ctx.lang) || undefined), tone: due?.late ? 'late' as const : undefined, depth: i.depth };
        }),
        more: items.length > max,
      };
    },
    destroy() {
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ news
function news(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let n: News;
  let box: HTMLElement;
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-news');
      box = document.createElement('div');
      root.appendChild(box);
      n = new News(box, { cfg: env.cfg });
      n.setData(state.news);
    },
    update: () => n.setData(state.news),
    // taller than the largest named size: the headline and the summary over several lines instead of one
    layout(b) {
      // (on screen: the box handed here is in the card's own pixels, smaller once the card grows)
      root.classList.toggle('is-big', b.zone === 'main' && root.getBoundingClientRect().height / b.rem >= 60);
    },
    data(topic) {
      if (topic === 'news' || topic === 'config') n.setData(state.news);
    },
    empty: () => box.style.display === 'none',
    destroy() {
      n.destroy();
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ photo
/**
 * Its own slideshow: a crossfade every intervalSec, starting at a different photo per item. The screen's photos, or
 * with "Fotos: Propias" (#41, props.photoSource mode 'own') a list of its own (ownPhotos.ts, the server reads the
 * card's saved source, order and special backgrounds), with its own "Efecto del tiempo" over it (cardWeather.ts).
 * While the page is hidden the photo stays and the next one loads; it goes in at once when the page shows again
 * after a while, with no crossfade (as the screen's photos do, widgets/photos.ts).
 */
function photo(item0: DisplayCanvasItem): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let idx = -1;
  let cur: HTMLElement | null = null;
  let listSig = '';
  // where the list on screen came from ('screen' or the own settings): another one comes in at once, not at the next change
  let listSrc = '';
  // photos of this list shown so far: once it is all of them, the card asks for the next batch (env.morePhotos)
  let round = 0;
  // the photo loading now, or loaded while the page is hidden; `due`: it goes on screen as soon as it can. One that an
  // earlier change started and that ends later neither shows nor sets the timer
  interface Coming { p: Photo; img: HTMLImageElement; loaded: boolean; due: boolean }
  let coming: Coming | null = null;
  // when the next change is due (ms)
  let dueAt = 0;
  let rule = state.photos?.rule ?? '';
  // its list (ownPhotos.ts): its own, the Fondo's while the sidebar has photos of its own, or the screen's; null while
  // its own is on its way
  let ownResp: PhotosResponse | null = null;
  let fx: CardWeather | null = null;
  /** the photo on screen, for a tap to open it whole (touch, #51) */
  let shownPh: { src: string; p: Photo } | null = null;
  /** what moves over it, and whether the next photo waits for its end (a video) */
  let clip: Clip | null = null;
  let waiting = false;
  const stopClip = (ms: number) => {
    clip?.leave(ms);
    clip = null;
    waiting = false;
  };
  // spread items over the list, so two photo cards do not show the same one
  const offset = [...item0.id].reduce((n, c) => n + c.charCodeAt(0), 0);
  const ownBlock = (): DisplayPhotoSource | null => {
    const ps = (env.item().props as Props).photoSource as DisplayPhotoSource | undefined;
    return ps && ps.mode === 'own' ? ps : null;
  };
  const srcOf = (b: DisplayPhotoSource | null) => (b ? JSON.stringify([b.source, b.stockTopic, b.order, b.immich, b.rulesSig, b.files ?? [], b.foldersSig, b.clips]) : 'screen');
  const resp = (): PhotosResponse | null => ownResp;
  const list = (): Photo[] => resp()?.photos ?? [];
  const sigOf = () => list().map((p) => p.url + clipSig(p.clip)).join('|');
  /**
   * Its list: its own, or the screen's photos. A card on the screen's photos keeps nothing and starts nothing, except
   * while the sidebar's photo has photos of its own: it then gets the Fondo's list, not the sidebar's (ownPhotos.ts).
   */
  const syncOwn = () => {
    ownResp = env.wantPhotos(ownBlock());
  };
  /** Its weather effect: only with its own photos and an effect chosen, never with Ahorro, lite mode or less motion. */
  const syncFx = () => {
    const b = ownBlock();
    const on = !!b && b.weatherFx !== 'off' && !env.calm() && !reducedMotion();
    if (!on) {
      fx?.destroy();
      fx = null;
      return;
    }
    fx ??= mountCardWeather(root);
    fx.set(env.weatherFx(), b!.weatherFx);
  };
  // "Cambiar de foto cada": 10 s to a day, as the screen's Fondo (a day is far below the largest setTimeout delay); a
  // special background with a pace of its own sets it while its photos show (#45)
  const everyMs = () => Math.min(86400, Math.max(10, Number(resp()?.intervalSec ?? (env.item().props as Props).intervalSec) || 60)) * 1000;
  // the pace the timer was set with: a new one (a rule began, ended or was edited) sets it again from now
  let timerMs = 0;
  /** The next change `ms` from now; a hidden page keeps only its time (onVisibility). */
  const arm = (ms = everyMs()) => {
    if (timer) clearTimeout(timer);
    timerMs = everyMs();
    dueAt = Date.now() + ms;
    timer = (document.hidden && cur) || waiting ? null : setTimeout(change, ms);
  };
  /** The next photo now, or as soon as it loads. */
  const show = () => bring(true);
  const change = () => {
    if (goesOn()) arm();
    // a video that repeats first gets to the end of this time round
    else if (clip?.finish()) {
      waiting = true;
      timer = null;
    } else if (coming && !coming.due) showComing();
    else show();
  };
  /** The only video of the list is on screen, and it repeats: it stays as it is. */
  const goesOn = () => {
    const [p, more] = list();
    return !!p && !more && !!clip?.goesOn && p.url === shownPh?.p.url && clipSig(p.clip) === clipSig(shownPh.p.clip);
  };
  /** The photo loaded ahead goes on screen, now or when it is loaded. */
  const showComing = () => {
    if (!coming) return;
    coming.due = true;
    arm();
    if (coming.loaded) put(coming);
  };
  const bring = (due: boolean) => {
    const photos = list();
    if (timer) clearTimeout(timer);
    timer = null;
    coming = null;
    if (!photos.length) {
      // its list is still on its way: the photo on screen stays until it comes
      if (!ownResp && cur) return;
      root.classList.add('is-empty');
      return;
    }
    root.classList.remove('is-empty');
    idx = idx < 0 ? offset % photos.length : (idx + 1) % photos.length;
    const p = photos[idx];
    if (p.clip?.still === false) clip?.freeze();
    waiting = false;
    // the whole batch has been on screen: the next one comes in for the next change (it continues from this photo)
    if (++round >= photos.length && photos.length > 1) {
      if (!env.moreOwnPhotos(p.file || p.id || '')) env.morePhotos(p.file || p.id || '');
    }
    const img = new Image();
    const mine: Coming = { p, img, loaded: false, due };
    coming = mine;
    img.decoding = 'async';
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!root.isConnected || coming !== mine) return;
      mine.loaded = true;
      if (mine.due && !(document.hidden && cur)) put(mine);
    };
    // a photo that does not load: the next one soon, not after a long interval (up to a day, #41)
    img.onerror = () => {
      if (!root.isConnected || coming !== mine) return;
      coming = null;
      arm(Math.min(everyMs(), 60_000));
    };
    // a gallery photo carries the display's credential (?k=): an <img> sends no header, and without it a screen on a
    // private link or a paired device gets 401 and the card stays black (only an admin session's cookie got through)
    const src = stillUrl(p);
    if (typeof src === 'string') img.src = src;
    else src.then((u) => { img.src = u; }, () => img.onerror?.(new Event('error')));
    if (due) arm();
  };
  /** A loaded photo on screen, over the one before. */
  const put = ({ p, img }: Coming) => {
    coming = null;
    const props = env.item().props as Props;
    const node = document.createElement('div');
    node.className = `cv-ph${props.fit === 'contain' ? ' contain' : ''}`;
    node.style.backgroundImage = `url("${img.src.replace(/["\\\n]/g, '')}")`;
    if (typeof p.focusX === 'number' && typeof p.focusY === 'number') node.style.backgroundPosition = `${(p.focusX * 100).toFixed(1)}% ${(p.focusY * 100).toFixed(1)}%`;
    // under the weather effect and the caption
    root.insertBefore(node, root.querySelector('.cv-phfx') ?? root.querySelector('.cv-ph-cap'));
    const old = cur;
    cur = node;
    if (old) {
      if (reducedMotion() || env.low() || noPhotoFade()) old.remove();
      else {
        node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1200, easing: 'ease-out' });
        setTimeout(() => old.remove(), 1250);
      }
    }
    stopClip(old && !reducedMotion() && !env.low() && !noPhotoFade() ? 900 : 0);
    if (p.clip) {
      const mine = startClip({
        root,
        before: () => root.querySelector('.cv-phfx') ?? root.querySelector('.cv-ph-cap'),
        rect: () => {
          const [w, h] = [root.clientWidth || 1, root.clientHeight || 1];
          return props.fit === 'contain' ? containRect(img.naturalWidth, img.naturalHeight, w, h) : percentRect(img.naturalWidth, img.naturalHeight, w, h, p.focusX, p.focusY);
        },
      }, p.clip, {
        delay: old ? 1350 : 150,
        onEnd: (played) => {
          if (clip !== mine || !waiting) return;
          waiting = false;
          if (played) change();
          else arm();
        },
      });
      clip = mine;
      // (one that repeats stays as long as a photo, see change)
      waiting = !!mine && p.clip.kind === 'video' && !repeats(p.clip);
      if (waiting && timer) {
        clearTimeout(timer);
        timer = null;
      }
    }
    shownPh = { src: img.src, p };
    photoShown(p.url);
    const cap = root.querySelector<HTMLElement>('.cv-ph-cap')!;
    const day = env.cfg().background.showDate ? takenDay(p.takenAt, ctx.lang) : '';
    cap.textContent = props.caption ? [p.title, p.place, day, p.author].filter(Boolean).join(' · ') : '';
    // the first photo of a page opened hidden: the one after it loads for when it shows
    if (document.hidden) hold();
  };
  /** The page is hidden: no timer, the next photo loads and waits. */
  const hold = () => {
    if (!clip?.rest()) stopClip(0);
    if (timer) clearTimeout(timer);
    timer = null;
    if (!coming && !goesOn()) bring(false);
  };
  const onVisibility = () => {
    if (document.hidden) {
      if (cur) hold();
      return;
    }
    // back after a while, or with a change due: the next photo now, the timer from here; else it goes on where it was
    if (noPhotoFade() || coming?.due || dueAt <= Date.now()) {
      if (coming) showComing();
      else change();
    } else timer = setTimeout(change, dueAt - Date.now());
  };
  // its "Oscurecer foto" (0 to 0.6, styles-canvas.css)
  const shade = () => {
    const d = Number((env.item().props as Props).dim);
    root.style.setProperty('--ph-dim', String(Number.isFinite(d) ? Math.min(0.6, Math.max(0, d)) : 0));
  };
  /** A list came (the screen's or its own): from its start at the next change, or at once for another source or rule. */
  const onList = () => {
    const sig = sigOf();
    const src = srcOf(ownBlock());
    if (timer && cur && everyMs() !== timerMs) arm();
    if (sig === listSig) return;
    listSig = sig;
    // a new batch: from its start at the next change (the photo on screen stays until then)
    round = 0;
    idx = -1;
    // another special background took over (or ended), or the card now shows other photos: they come in now
    const r = resp()?.rule ?? '';
    if (r !== rule || src !== listSrc) {
      // (an empty list, its own still on its way: the next one that comes still counts as new)
      if (sig) {
        rule = r;
        listSrc = src;
      }
      show();
    } else if (!cur) show();
    // (hidden: the photo waiting is one of the new list, never one that was just taken out)
    else if (document.hidden) bring(coming?.due ?? false);
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-photo');
      root.addEventListener('pointerup', (ev) => {
        if (!shownPh || !calTouchOn(env.cfg()) || !isTap(ev) || (ev.pointerType === 'mouse' && ev.button > 0)) return;
        showPhoto(shownPh.src, shownPh.p);
      });
      root.toggleAttribute('data-photo-tap', calTouchOn(env.cfg()));
      swipeArea(root, {
        setting: 'swipePhotos',
        can: () => list().length > 1,
        go: (dir) => {
          const n = list().length;
          // `show` goes one on from here, and starts the list again from a negative one: two back, round the end
          if (dir < 0) idx = (Math.max(idx, 0) + n - 2) % n;
          show();
        },
      });
      shade();
      const cap = document.createElement('div');
      cap.className = 'cv-ph-cap';
      root.appendChild(cap);
      syncOwn();
      syncFx();
      listSig = sigOf();
      listSrc = srcOf(ownBlock());
      rule = resp()?.rule ?? '';
      document.addEventListener('visibilitychange', onVisibility);
      show();
    },
    update() {
      root.toggleAttribute('data-photo-tap', calTouchOn(env.cfg()));
      shade();
      syncOwn();
      syncFx();
      // other photos than the list on screen: they come in as soon as their list is here
      if (srcOf(ownBlock()) !== listSrc) {
        onList();
        return;
      }
      idx = Math.max(-1, idx - 1);
      show();
    },
    data(topic) {
      if (topic === 'weather') {
        if (fx) syncFx();
        return;
      }
      if (topic !== 'photos') return;
      syncOwn();
      onList();
    },
    destroy() {
      document.removeEventListener('visibilitychange', onVisibility);
      stopClip(0);
      swipeArea(root, null);
      if (timer) clearTimeout(timer);
      timer = null;
      coming = null;
      fx?.destroy();
      fx = null;
      env.releasePhotos();
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ saved widget
function widget(item0: DisplayCanvasItem): CanvasAdapter {
  let env: AdapterEnv;
  let box: HTMLElement;
  let id = String((item0.props as Props).widgetId || '');
  // the card's "Estilo de la gráfica", for the electricity prices drawn in it (custom.ts reads it from the box)
  const style = () => {
    box.dataset.chartStyle = (env.item().props as Props).chartStyle === 'background' ? 'background' : 'below';
  };
  return {
    mount(root, e) {
      env = e;
      root.classList.add('cv-widget');
      box = document.createElement('div');
      box.className = 'cv-media';
      root.appendChild(box);
      style();
      env.mediaBox(id, box);
    },
    update() {
      const next = String((env.item().props as Props).widgetId || '');
      const was = box.dataset.chartStyle;
      style();
      // another style for the same widget: its box again, so it is drawn again
      if (next === id && was !== box.dataset.chartStyle) {
        env.mediaBox(id, null);
        env.mediaBox(id, box);
      }
      if (next === id) return;
      env.mediaBox(id, null);
      id = next;
      env.mediaBox(id, box);
    },
    destroy() {
      env.mediaBox(id, null);
      box.remove();
    },
  };
}

// ------------------------------------------------------------------------------------------------ value
/** The value as text: a number with the item's decimals, true/false as Sí/No, a word as it came, a list's items with commas. */
export function valueText(v: DisplayValue['v'], decimals: number): string {
  if (typeof v === 'number') return fmtNum(v, decimals);
  if (typeof v === 'boolean') return ctx.t(v ? 'valYes' : 'valNo');
  if (Array.isArray(v)) return v.join(', ');
  return v;
}

/**
 * Valor: a value pushed to the server (POST /api/hooks/values), only for the keys this screen shows. Its label and
 * unit are the item's, else the ones sent with the value. "hace 5 min" under it, greyed once it is older than the
 * item's staleAfterMin (0: never). "Esperando datos" before the first answer, "Sin datos" when the server has none.
 * Everything is written as text: a value is never read as HTML, a URL or a colour.
 */
function value(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let last: AdapterBox | null = null;
  let sig = '';
  const render = (force = false) => {
    const p = env.item().props as Props;
    const key = String(p.key || '');
    const rec = key ? env.values.get(key) : null;
    const minute = Math.floor(Date.now() / 60_000);
    const next = JSON.stringify([env.item().v, rec, minute, ctx.lang]);
    if (next === sig && !force) return;
    sig = next;
    root.textContent = '';
    const head = document.createElement('div');
    head.className = 'cv-val-head';
    if (p.icon) head.appendChild(Object.assign(document.createElement('span'), { className: 'cv-val-icon', textContent: String(p.icon) }));
    head.appendChild(Object.assign(document.createElement('span'), { className: 'cv-val-label', textContent: String(p.label || rec?.l || key) }));
    const num = document.createElement('div');
    num.className = 'cv-val-num';
    const decimals = Math.min(3, Math.max(0, Number(p.decimals ?? 1)));
    const text = rec ? valueText(rec.v, decimals) : '–';
    const b = Object.assign(document.createElement('b'), { textContent: text });
    // a word (or Sí/No) is set smaller than a number
    if (rec && typeof rec.v !== 'number') b.className = 'is-text';
    num.appendChild(b);
    const unit = String(p.unit || rec?.u || '');
    if (unit && rec && typeof rec.v === 'number') num.appendChild(Object.assign(document.createElement('span'), { className: 'cv-val-unit', textContent: unit }));
    const stale = !rec || (Number(p.staleAfterMin) > 0 && Date.now() - rec.at > Number(p.staleAfterMin) * 60_000);
    const noteKey = !key ? 'cvSetup' : rec === undefined ? 'cvNoValue' : rec === null ? 'cvNoData' : '';
    const note = Object.assign(document.createElement('div'), { className: 'cv-val-note', textContent: noteKey ? ctx.t(noteKey) : ago(rec!.at) });
    root.append(head, num, note);
    root.classList.toggle('is-stale', stale);
    if (last) fit(last);
  };
  const fit = (box: AdapterBox) => {
    const line = root.dataset.mini !== undefined && root.dataset.mh === '1';
    root.classList.toggle('is-mline', line);
    root.classList.remove('no-label');
    // "Tamaño de letra fijo" (#63): the size the box gives, a value too wide ends in … (.is-fixtext)
    const fixed = fixedText(root, env);
    if (line) return fitLine(box, fixed);
    const wk = bigType(root, box, 18, Number(env.item().style?.scale) || 1, root.dataset.room !== undefined ? 16 : 0, 4);
    if (!fixed) fitWidth(root, root.querySelector('.cv-val-num'), wk);
  };
  /**
   * One row high: the label and the value side by side on one line ("hace 5 min" left out), the value as large
   * as the height allows; the label gives way first (its "..."), then goes when too little of it would show.
   */
  const fitLine = (box: AdapterBox, fixed: boolean) => {
    let wk = Math.min(1.2, Math.max(0.3, innerH(root, box) / 6.4)) * (Number(env.item().style?.scale) || 1);
    root.style.setProperty('--wk', wk.toFixed(3));
    const label = root.querySelector<HTMLElement>('.cv-val-label');
    if (label && (label.clientWidth < 3 * box.rem || (label.scrollWidth > label.clientWidth + 1 && label.clientWidth < 7 * box.rem))) root.classList.add('no-label');
    if (fixed) return;
    for (let i = 0; i < 16 && wk > 0.3 && (root.scrollWidth > root.clientWidth + 1 || root.scrollHeight > root.clientHeight + 1); i++) {
      wk *= 0.92;
      root.style.setProperty('--wk', wk.toFixed(3));
    }
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-value');
      render(true);
    },
    update: () => render(true),
    layout(box) {
      last = box;
      root.dataset.size = box.size;
      fit(box);
    },
    tick(t) {
      if (t.minuteChanged) render();
    },
    data(topic) {
      if (topic === 'values' || topic === 'config') render();
    },
    // the label whole and the value large (#51), when the card had to cut them
    big(): BigView | null {
      const p = env.item().props as Props;
      const key = String(p.key || '');
      const rec = key ? env.values.get(key) : null;
      if (!rec) return null;
      const decimals = Math.min(3, Math.max(0, Number(p.decimals ?? 1)));
      const unit = String(p.unit || rec.u || '');
      const num = valueText(rec.v, decimals);
      return { em: p.icon ? String(p.icon) : undefined, title: String(p.label || rec.l || key), big: unit && typeof rec.v === 'number' ? `${num} ${unit}` : num, text: ago(rec.at) };
    },
    destroy() {
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ heading
/** "Sección": a title with an emoji on a thin band, a line under it, to group the cards around it. */
function heading(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  const render = () => {
    const p = env.item().props as Props;
    root.textContent = '';
    root.classList.toggle('is-center', p.align === 'center');
    root.classList.toggle('has-line', p.line !== false);
    const row = document.createElement('div');
    row.className = 'cv-heading-row';
    if (p.icon) {
      const ic = document.createElement('span');
      ic.className = 'cv-heading-ico';
      ic.textContent = String(p.icon);
      row.appendChild(ic);
    }
    const t = document.createElement('span');
    t.className = 'cv-heading-t';
    t.textContent = String(p.title ?? '');
    row.appendChild(t);
    root.appendChild(row);
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-heading');
      render();
    },
    update: () => render(),
    layout(box) {
      // the title takes about half the band's height, never more than a large heading; the text size multiplies
      // that (--cv-scale in the CSS), so it is not clamped away
      bigType(root, box, 6);
    },
    // nothing written yet: the band is not drawn
    empty: () => !String((env.item().props as Props).title ?? '').trim() && !String((env.item().props as Props).icon ?? '').trim(),
    destroy() {
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ spacer
const spacer = (): CanvasAdapter => ({
  mount(root) {
    root.classList.add('cv-spacer');
  },
  update() {},
  destroy() {},
});

// ------------------------------------------------------------------------------------------------ placeholder
/** A neutral card: not allowed on this server, hidden while private, not set up, or not drawn by this version yet. */
export function placeholder(reason: 'feature' | 'privacy' | 'setup' | 'soon'): CanvasAdapter {
  return {
    mount(root) {
      root.classList.add('cv-ph-card', `is-${reason}`);
      if (reason === 'privacy') {
        // the same lock as the privacy badge (static markup)
        const lock = document.createElement('span');
        lock.className = 'cv-lock';
        lock.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
        root.appendChild(lock);
      }
      const key = reason === 'feature' ? 'cvNotAvailable' : reason === 'privacy' ? 'cvPrivate' : reason === 'setup' ? 'cvSetup' : 'cvSoon';
      root.appendChild(Object.assign(document.createElement('span'), { className: 'cv-ph-text', textContent: ctx.t(key) }));
    },
    update() {},
    destroy() {},
  };
}

export const CONTENT_ADAPTERS: Record<string, (item: DisplayCanvasItem) => CanvasAdapter> = {
  message,
  todo,
  news,
  photo,
  widget,
  value,
  spacer,
  heading,
};
