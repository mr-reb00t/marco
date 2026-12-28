// "What's new": a presentation per version of Marco, shown once in the admin after an update. One folder per version
// (web/admin/news/1.0.0): slides.tsx says what is on each slide, and a file per language has its texts. Adding the folder
// is all there is to do; CONTRIBUTING.md has the steps and `#/whats-new` shows it at any time.
//
// Plain TypeScript (no JSX, no DOM at import time), so the server tests can load it. It is in the admin's main bundle: the
// folders and the dialog are only read when a presentation opens (NewsHost.tsx).
import type { ComponentChildren } from 'preact';
import type { Caps } from '../caps';
import { allowed, type Gate, type NavGroupView } from '../navFilter';
import { compareVersions } from '../updates';

/** What a slide shows. Its texts are in the language files, under `id`. */
export type NewsSlide = {
  id: string;
  /** the goodbye ("All set"): only once, at the very end, when several versions are shown in one go */
  closing?: true;
  /** only there: Marco Cloud reaches the internet and not the house, so some things are told in another way */
  edition?: Caps['edition'];
  /** the button that takes there (a page of the admin and, if it helps, one of its cards) */
  to?: { page: string; anchor?: string; feature?: Gate };
  /** the slide is left out on a server without this (one of several is enough) */
  feature?: Gate;
  /** the same for its points, in their order */
  points?: readonly (Gate | undefined)[];
} & (
  | {
      /** the display in demo mode: what comes after "/?demo=1" */
      screen: string;
      /** its clock is the one of now (default: a quarter to six in the afternoon) */
      now?: true;
    }
  | { picture: (p: { groups: readonly NavGroupView[]; caps: Caps }) => ComponentChildren }
);

export interface NewsText {
  /** the version's name, in the list of the ones before */
  title: string;
  slides: Record<string, { title: string; text: string; points?: string[]; button?: string }>;
}

export const SLIDES = import.meta.glob<{ slides: NewsSlide[] }>('./*/slides.tsx');
/** The versions with a presentation, the newest first. */
export const NEWS_VERSIONS: readonly string[] = Object.keys(SLIDES).map((p) => p.split('/')[1]).sort((a, b) => compareVersions(b, a));

/** The slides and points this server can keep its word about. */
export function slidesFor(caps: Caps, slides: readonly NewsSlide[], text: NewsText): { slides: NewsSlide[]; text: NewsText } {
  const shown = slides.filter((s) => (!s.edition || s.edition === caps.edition) && allowed(caps, s.feature)).map((s) => (allowed(caps, s.to?.feature) ? s : { ...s, to: undefined }));
  const words = shown.map((s) => {
    const w = text.slides[s.id];
    return [s.id, { ...w, button: s.to && w.button, points: w.points?.filter((_, i) => allowed(caps, s.points?.[i])) }] as const;
  });
  return { slides: shown, text: { ...text, slides: Object.fromEntries(words) } };
}

export interface News {
  version: string;
  /** the ones this house skipped (0.70 to 1.1): their slides follow in the same presentation, the newest first */
  missed: string[];
  /** others to open from the last slide, the newest first */
  earlier: string[];
}

/** The presentation of the installed version, or of the last one before it that had one; null when there is none. */
export function newsNow(caps: Caps, versions = NEWS_VERSIONS): News | null {
  const [version, ...earlier] = versions.filter((v) => compareVersions(v, caps.version) <= 0);
  return version ? { version, missed: [], earlier } : null;
}

/** What to show by itself: everything the household has not seen, the newest version first. `seen`: config.admin.newsSeen. */
export function newsDue(caps: Caps, seen: string | undefined, versions = NEWS_VERSIONS): News | null {
  const due = newsNow(caps, seen ? versions.filter((v) => compareVersions(v, seen) > 0) : versions);
  return due && { version: due.version, missed: due.earlier, earlier: [] };
}

/** One version of what is shown. */
export interface NewsChapter {
  version: string;
  slides: NewsSlide[];
  text: NewsText;
}

/** Several versions in one go: a single goodbye, the newest one's, after the last slide of all. */
export function joinChapters(chapters: readonly NewsChapter[]): NewsChapter[] {
  if (chapters.length < 2) return [...chapters];
  const from = chapters.find((c) => c.slides.some((s) => s.closing));
  const bye = from?.slides.find((s) => s.closing);
  const out = chapters.map((c) => ({ ...c, slides: c.slides.filter((s) => !s.closing) })).filter((c) => c.slides.length);
  const end = out[out.length - 1];
  if (bye && end) out[out.length - 1] = { ...end, slides: [...end.slides, bye], text: { ...end.text, slides: { ...end.text.slides, [bye.id]: from!.text.slides[bye.id] } } };
  return out;
}

/** `#/whats-new` (the newest one there is, of this version or of the next) and `#/whats-new/1.0.0`. (`#/news` is the RSS page.) */
export function newsAt(hash: string, versions = NEWS_VERSIONS): News | null {
  const m = /^#\/?whats-new(?:\/([\w.-]+))?$/.exec(hash);
  const at = m ? versions.indexOf(m[1] ?? versions[0]) : -1;
  return at < 0 ? null : { version: versions[at], missed: [], earlier: versions.slice(at + 1) };
}

/** What changed in a version, for Marco Cloud: the changelog is about a server at home, and in English. */
export interface NewsChanges {
  groups: { title: string; items: string[] }[];
}
const CHANGES = import.meta.glob<{ default: NewsChanges }>('./*/cloud/*.json');
export const hasChanges = (version: string): boolean => `./${version}/cloud/en.json` in CHANGES;
export const changesOf = (version: string, lang: string): Promise<NewsChanges> => (CHANGES[`./${version}/cloud/${lang}.json`] ?? CHANGES[`./${version}/cloud/en.json`])().then((m) => m.default);

export const CHANGES_EVENT = 'marco:changes';
/** The whole list of a version, in Marco Cloud (components/Updates.tsx WhatsNewHost). */
export const openChanges = (version: string): void => void window.dispatchEvent(new CustomEvent(CHANGES_EVENT, { detail: version }));

export const NEWS_EVENT = 'marco:news';
/** Open it again: the version on Home, Status and the account menu. */
export const openNews = (): void => void window.dispatchEvent(new Event(NEWS_EVENT));
