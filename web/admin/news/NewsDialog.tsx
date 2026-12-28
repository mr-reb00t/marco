// "What's new" as it is seen: a picture and a few words per slide. Arrows, a swipe or the buttons go through it; the
// cross, Escape, the last button and a button that takes to a page all mean "seen", "See it later" does not.
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { caps, isSelfHosted } from '../caps';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/icons';
import { Button } from '../components/ui';
import { GITHUB_ISSUES_URL } from '../feedbackForm';
import { useFocusTrap } from '../focusTrap';
import { getLang, t } from '../i18n';
import { pageHref, type NavGroupView } from '../navFilter';
import { REPO_URL } from '../../shared/project';
import { hasChanges, joinChapters, openChanges, SLIDES, slidesFor, type News, type NewsChapter, type NewsText } from './index';
import { NewsScreen } from './NewsScreen';
import './news.css';

const TEXTS = import.meta.glob<{ default: NewsText }>('./*/*.json');
const textOf = (version: string, lang: string): Promise<NewsText> => (TEXTS[`./${version}/${lang}.json`] ?? TEXTS[`./${version}/en.json`])().then((m) => m.default);

export interface NewsDialogProps {
  news: News;
  /** it was not seen yet: "See it later" makes sense */
  unseen: boolean;
  groups: readonly NavGroupView[];
  slug: string;
  go: (route: string) => void;
  onLater: () => void;
  onDone: () => void;
  /** the form for comments (Marco Cloud); without it, the issues on GitHub */
  onFeedback?: () => void;
  /** another version, from the list of the last slide */
  onOpen: (version: string) => void;
}

interface Loaded {
  chapters: NewsChapter[];
  earlier: { version: string; title: string }[];
}

const load = async (version: string, lang: string): Promise<NewsChapter> => {
  const [{ slides }, text] = await Promise.all([SLIDES[`./${version}/slides.tsx`](), textOf(version, lang)]);
  return { version, ...slidesFor(caps(), slides, text) };
};

export function NewsDialog({ news, unseen, groups, slug, go, onLater, onDone, onFeedback, onOpen }: NewsDialogProps) {
  const lang = getLang();
  const [got, setGot] = useState<Loaded | null>(null);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(box);
  const versions = [news.version, ...news.missed];
  useEffect(() => {
    let alive = true;
    Promise.all([Promise.all(versions.map((v) => load(v, lang))), Promise.all(news.earlier.map(async (version) => ({ version, title: (await textOf(version, lang)).title })))]).then(
      ([chapters, earlier]) => {
        if (!alive) return;
        setAt(0);
        setGot({ chapters: joinChapters(chapters), earlier });
      },
      (e) => {
        // the server changed version under this page: the next time it opens
        console.warn('[news]', e);
        if (alive) onLater();
      },
    );
    return () => {
      alive = false;
    };
  }, [versions.join(), lang]);

  // the slides of every chapter in a row; `first`: where the one on view starts
  const all = got?.chapters.flatMap((c) => c.slides.map((slide) => ({ slide, chapter: c }))) ?? [];
  const last = Math.max(0, all.length - 1);
  const to = (n: number) => setAt(Math.max(0, Math.min(last, n)));
  const live = useRef({ at, to, onDone });
  live.current = { at, to, onDone };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const c = live.current;
      if (e.key === 'Escape') c.onDone();
      else if (e.key === 'ArrowRight') c.to(c.at + 1);
      else if (e.key === 'ArrowLeft') c.to(c.at - 1);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  // a finger to the side (up and down is for reading, on a small phone)
  const down = useRef<{ id: number; x: number; y: number } | null>(null);
  const swipe = {
    onPointerDown: (e: PointerEvent) => void (down.current = e.pointerType === 'mouse' || !e.isPrimary ? null : { id: e.pointerId, x: e.clientX, y: e.clientY }),
    onPointerCancel: () => void (down.current = null),
    onPointerUp: (e: PointerEvent) => {
      const d = down.current;
      down.current = null;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - d.y) * 1.4) to(at + (dx < 0 ? 1 : -1));
    },
  };

  const slide = all[at]?.slide;
  const chapter = all[at]?.chapter;
  const words = chapter?.text.slides[slide.id];
  const startOf = (c: NewsChapter) => all.findIndex((x) => x.chapter === c);
  const first = chapter ? startOf(chapter) : 0;
  const several = (got?.chapters.length ?? 0) > 1;
  const page = slide?.to && groups.flatMap((g) => g.pages).find((p) => p.id === slide.to!.page);
  const end = at === last;
  return (
    <div class="modal-backdrop news-backdrop">
      <div class="modal news" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box} {...swipe}>
        <button type="button" class="icon-btn news__x" onClick={onDone} aria-label={t('Cerrar')} title={t('Cerrar')}>
          <Icon name="x" size={17} />
        </button>
        {got && chapter && words ? (
          <>
            <div class="news__pic" key={`p${chapter.version}${slide.id}`}>
              {'screen' in slide ? <NewsScreen query={slide.screen} live={slide.now} /> : slide.picture({ groups, caps: caps() })}
            </div>
            <div class="news__side">
              {several && (
                <div class="news__versions" role="group" aria-label={t('Versiones')}>
                  {got.chapters.map((c) => (
                    <button type="button" key={c.version} class={c === chapter ? 'is-on' : ''} aria-current={c === chapter ? 'true' : undefined} onClick={() => to(startOf(c))}>
                      {c.text.title}
                    </button>
                  ))}
                </div>
              )}
              <div class="news__scroll" aria-live="polite">
                <div class="news__text" key={`t${chapter.version}${slide.id}`}>
                  {!several && !slide.closing && chapter.text.title !== words.title && <div class="news__version">{chapter.text.title}</div>}
                  <h2 id={titleId}>{words.title}</h2>
                  <p>{words.text}</p>
                  {!!words.points?.length && (
                    <ul>
                      {words.points.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                  {page && words.button && (
                    <a
                      class="btn btn--default news__go"
                      href={pageHref(page, slug, slide.to!.anchor)}
                      onClick={(e) => {
                        onDone();
                        // the address is this one already: to the card again
                        if (e.currentTarget.getAttribute('href')?.endsWith(location.hash)) go(location.hash.slice(2));
                      }}
                    >
                      {words.button} <Icon name="right" size={15} />
                    </a>
                  )}
                  {end && (
                    <>
                      <div class="news__links">
                        {isSelfHosted() ? (
                          <>
                            <a href={several ? `${REPO_URL}/releases` : `${REPO_URL}/releases/tag/v${chapter.version}`} target="_blank" rel="noopener noreferrer">
                              <Icon name="list" size={17} /> <span>{t('Todos los cambios')}</span> <Icon name="external" size={14} />
                            </a>
                            <a href={`${REPO_URL}/blob/main/docs/GUIDE.md`} target="_blank" rel="noopener noreferrer">
                              <Icon name="help" size={17} /> <span>{t('La guía')}</span> <Icon name="external" size={14} />
                            </a>
                          </>
                        ) : (
                          got.chapters.filter((c) => hasChanges(c.version)).map((c) => (
                            <button type="button" key={c.version} onClick={() => (onDone(), openChanges(c.version))}>
                              <Icon name="list" size={17} /> <span>{several ? `${t('Todos los cambios')}: ${c.text.title}` : t('Todos los cambios')}</span>
                            </button>
                          ))
                        )}
                        {onFeedback ? (
                          <button type="button" onClick={() => (onDone(), onFeedback())}>
                            <Icon name="message" size={17} /> <span>{t('Cuéntanos algo')}</span>
                          </button>
                        ) : (
                          <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer">
                            <Icon name="message" size={17} /> <span>{t('Cuéntanos algo')}</span> <Icon name="external" size={14} />
                          </a>
                        )}
                      </div>
                      {got.earlier.length > 0 && (
                        <div class="news__earlier">
                          <h3>{t('De versiones anteriores')}</h3>
                          {got.earlier.map((v) => (
                            <button type="button" class="link-btn" key={v.version} onClick={() => onOpen(v.version)}>
                              {v.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div class="news__foot">
                <div class="news__dots">
                  {chapter.slides.map((s, n) => (
                    <button type="button" key={s.id} class={s === slide ? 'is-on' : ''} aria-current={s === slide ? 'step' : undefined} aria-label={`${n + 1}/${chapter.slides.length}: ${chapter.text.slides[s.id].title}`} onClick={() => to(first + n)} />
                  ))}
                </div>
                <div class="news__nav">
                  {unseen && !end && (
                    <Button variant="ghost" class="news__later" onClick={onLater}>
                      {t('Ver luego')}
                    </Button>
                  )}
                  <span class="spacer" />
                  <button type="button" class="btn btn--default btn--icon" onClick={() => to(at - 1)} disabled={at === 0} aria-label={t('Atrás')} title={t('Atrás')}>
                    <Icon name="left" size={18} />
                  </button>
                  <Button variant="primary" class="news__next" onClick={() => (end ? onDone() : to(at + 1))}>
                    {end ? t('Entendido') : t('Siguiente')}
                  </Button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div class="news__wait" id={titleId} aria-label={t('Novedades')}>
            <BrandMark size={64} />
          </div>
        )}
      </div>
    </div>
  );
}
