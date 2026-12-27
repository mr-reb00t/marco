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
  /** others to open from the last slide, the newest first */
  earlier: string[];
}

/** The presentation of the installed version, or of the last one before it that had one; null when there is none. */
export function newsNow(caps: Caps, versions = NEWS_VERSIONS): News | null {
  const [version, ...earlier] = versions.filter((v) => compareVersions(v, caps.version) <= 0);
  return version ? { version, earlier } : null;
}

/** What to show by itself: the newest one the household has not seen, with the others it missed. `seen`: config.admin.newsSeen. */
export function newsDue(caps: Caps, seen: string | undefined, versions = NEWS_VERSIONS): News | null {
  return newsNow(caps, seen ? versions.filter((v) => compareVersions(v, seen) > 0) : versions);
}

/** `#/whats-new` (the newest one there is, of this version or of the next) and `#/whats-new/1.0.0`. (`#/news` is the RSS page.) */
export function newsAt(hash: string, versions = NEWS_VERSIONS): News | null {
  const m = /^#\/?whats-new(?:\/([\w.-]+))?$/.exec(hash);
  const at = m ? versions.indexOf(m[1] ?? versions[0]) : -1;
  return at < 0 ? null : { version: versions[at], earlier: versions.slice(at + 1) };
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
