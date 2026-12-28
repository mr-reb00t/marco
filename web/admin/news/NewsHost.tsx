// Decides when "What's new" opens (news/index.ts has what): by itself after an update, never over something else that is
// open or being changed, and whenever somebody asks for it. The dialog and the slides are loaded only then.
import type { ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { StoredConfig } from '../../shared/types';
import { newsSeenAt } from '../../../server/core/homeCore.js';
import { caps } from '../caps';
import type { NavGroupView } from '../navFilter';
import { compareVersions } from '../updates';
import { NEWS_EVENT, newsAt, newsDue, newsNow, type News } from './index';
import type { NewsDialogProps } from './NewsDialog';

/** "See it later" was pressed, or it could not be saved as seen: not again until the admin is opened again. */
let later = false;
const LOOK_MS = 700;

/** Another dialog or menu is open, somebody is writing, or the page is not in view. */
const busyPage = () => document.hidden || !!document.querySelector('[aria-modal="true"], .sheet-backdrop, [role="menu"]') || !!document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');

export function NewsHost({ saved, busy, returning, groups, slug, commit, go, onFeedback }: {
  saved: StoredConfig;
  /** unsaved changes, or something of the admin's frame open */
  busy: boolean;
  /** this page is the way back from signing in somewhere else: not the moment */
  returning: boolean;
  groups: readonly NavGroupView[];
  /** the chosen screen's, for the addresses ('' with a single one) */
  slug: string;
  commit: (fn: (d: StoredConfig) => void) => Promise<StoredConfig>;
  go: (route: string) => void;
  onFeedback?: () => void;
}) {
  const [open, setOpen] = useState<News | null>(null);
  const [Dialog, setDialog] = useState<ComponentType<NewsDialogProps> | null>(null);
  const load = () => import('./NewsDialog').then((m) => setDialog(() => m.NewsDialog));
  const seen = saved.admin?.newsSeen;
  const due = later || returning || open ? null : newsDue(caps(), seen);
  const seenNow = useRef(seen);
  seenNow.current = seen;
  const now = useRef({ busy, due });
  now.current = { busy, due };

  useEffect(() => {
    if (!due) return;
    // (the page may have stopped being free while the dialog was loading: it asks again)
    const id = setInterval(() => {
      const { busy: b, due: d } = now.current;
      if (b || busyPage() || !d) return;
      clearInterval(id);
      load().then(() => (now.current.busy || busyPage() ? undefined : setOpen(now.current.due)), (e) => console.warn('[news]', e));
    }, LOOK_MS);
    return () => clearInterval(id);
  }, [due?.version]);

  useEffect(() => {
    const show = (n: News | null) => {
      if (!n) return;
      setOpen(n);
      load().catch((e) => console.warn('[news]', e));
    };
    const byHash = () => {
      const n = newsAt(location.hash);
      if (!n) return;
      history.replaceState(null, '', `${location.pathname}${location.search}#/home`);
      show(n);
    };
    // (before it was seen, with the versions this house skipped)
    const ask = () => show(newsDue(caps(), seenNow.current) ?? newsNow(caps()));
    byHash();
    window.addEventListener('hashchange', byHash);
    window.addEventListener(NEWS_EVENT, ask);
    return () => {
      window.removeEventListener('hashchange', byHash);
      window.removeEventListener(NEWS_EVENT, ask);
    };
  }, []);

  if (!open || !Dialog) return null;
  const done = () => {
    setOpen(null);
    const { version } = caps();
    if (seen && compareVersions(version, seen) <= 0) return;
    // until the server has it, or if it could not be saved: it comes back the next time
    later = true;
    commit((d) => {
      const admin = newsSeenAt(d.admin, version);
      if (admin) d.admin = admin;
    }).catch((e) => console.warn('[news]', e));
  };
  return (
    <Dialog
      news={open}
      unseen={!!newsDue(caps(), seen)}
      groups={groups}
      slug={slug}
      go={go}
      onLater={() => {
        later = true;
        setOpen(null);
      }}
      onDone={done}
      onFeedback={onFeedback}
      onOpen={(version) => setOpen({ version, missed: [], earlier: open.earlier.filter((v) => compareVersions(v, version) < 0) })}
    />
  );
}
