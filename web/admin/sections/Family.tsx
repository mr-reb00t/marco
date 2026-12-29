// Familia: members, routines with stars, rewards, pocket money (FamilyMoney.tsx) and the family link (server/core/familyCore.js, server/family.js,
// docs/ARCHITECTURE.md "Familia"). Members, routines and rewards are config (saved with the save bar). What was done, the
// stars and the family link are live state (GET /api/admin/family) and change at once.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { choresForDay, KIDS_PRESETS, MAX_CHORES, MAX_MEMBERS, MAX_REWARDS, PASTELS } from '../../../server/core/familyCore.js';
import { CANVAS_KINDS, canvasCards } from '../../../server/core/canvasCore.js';
import type { AppConfig, ChoreSlot, FamilyAdminState, FamilyChore, FamilyMember, FeatureName, StoredConfig } from '../../shared/types';
import { api, ApiError } from '../api';
import { serverOrigin } from '../origin';
import { isLocalhost, shareOrigin } from '../components/DisplayAccess';
import { choiceDialog, confirmDialog, toast } from '../components/feedback';
import { AvatarFace, MemberAvatarPicker } from '../components/AvatarPhoto';
import { FamilyAccessCard } from '../components/FamilyAccess';
import { has } from '../caps';
import { Icon, type IconName } from '../components/icons';
import { CopyField, Qr } from '../components/share';
import { Button, Callout, Card, ColorPicker, EmojiPicker, Empty, Field, Modal, NumberInput, PageHeader, ReorderButtons, Segmented, Select, TextInput, Toggle, ToggleRow, WeekdayPicker } from '../components/ui';
import { fmtDateTime, fmtTime, todayIn, weekdayNames } from '../dates';
import { relTime, t } from '../i18n';
import { emojiForTitle, guessEmoji } from '../choreEmoji';
import { setPreviewFamilyQr } from '../livePreview';
import { allSourceOptions, moveItem, uid } from '../util';
import type { SectionProps } from './common';
import { BinsTab } from './FamilyBins';
import { MoneyTab } from './FamilyMoney';
import { ShiftsTab } from './FamilyShifts';
import { TimetableTab } from './FamilyTimetable';

type Tab = 'members' | 'routines' | 'rewards' | 'money' | 'timetable' | 'shifts' | 'bins' | 'access';
const TABS: { id: Tab; label: string; icon: IconName; feature?: FeatureName }[] = [
  { id: 'members', label: 'Miembros', icon: 'users' },
  { id: 'routines', label: 'Rutinas', icon: 'checklist' },
  { id: 'rewards', label: 'Premios', icon: 'star' },
  { id: 'money', label: 'Paga', icon: 'coins' },
  { id: 'timetable', label: 'Horario escolar', icon: 'calendar', feature: 'timetable' },
  { id: 'shifts', label: 'Turnos', icon: 'clock', feature: 'shifts' },
  { id: 'bins', label: 'Basura', icon: 'trash', feature: 'bins' },
  { id: 'access', label: 'Acceso', icon: 'link' },
];

/** The tabs this server has. */
const tabs = () => TABS.filter((x) => !x.feature || has(x.feature));

/** Tab named by the route anchor: #/family/fam-routines (or #/family/routines). */
function tabFromHash(): Tab | null {
  const a = (location.hash.replace(/^#\/?/, '').split('/')[1] || '').replace(/^fam-/, '');
  if (a === 'screen' || a === 'people') return 'access';
  return tabs().some((x) => x.id === a) ? (a as Tab) : null;
}

export const SLOTS: { id: ChoreSlot; label: string; emoji: string }[] = [
  // "Por la …": 'Mañana' alone is already "tomorrow" in the dictionaries
  { id: 'morning', label: 'Por la mañana', emoji: '☀️' },
  { id: 'afternoon', label: 'Por la tarde', emoji: '🌤️' },
  { id: 'evening', label: 'Por la noche', emoji: '🌙' },
  { id: 'any', label: 'Cualquier momento', emoji: '✨' },
];

/** "Añadir rutinas de ejemplo" (titles are stored in the admin's language). */
const EXAMPLE_CHORES: { title: string; emoji: string; slot: ChoreSlot; days: number[] }[] = [
  { title: 'Lavarse los dientes', emoji: '🪥', slot: 'morning', days: [] },
  { title: 'Hacer la cama', emoji: '🛏️', slot: 'morning', days: [] },
  { title: 'Deberes', emoji: '📚', slot: 'afternoon', days: [1, 2, 3, 4, 5] },
  { title: 'Recoger los juguetes', emoji: '🧸', slot: 'evening', days: [] },
  { title: 'Poner la mesa', emoji: '🍽️', slot: 'evening', days: [] },
  { title: 'Lavarse los dientes', emoji: '🪥', slot: 'evening', days: [] },
];

const EXAMPLE_REWARDS = [
  { title: 'Elegir la peli del viernes', emoji: '🎬', cost: 10 },
  { title: 'Helado', emoji: '🍦', cost: 15 },
  { title: '30 min más de tablet', emoji: '📱', cost: 20 },
];

/** Readable text of a family API error. */
export function errorText(e: unknown): string {
  const err = e as ApiError;
  const code = (err?.body as { code?: string } | null)?.code ?? err?.message;
  const map: Record<string, string> = {
    unknown_chore: 'Guarda los cambios antes de marcar esta rutina.',
    unknown_member: 'Guarda los cambios antes de usar esta persona.',
    unknown_reward: 'Guarda los cambios antes de canjear este premio.',
    not_today: 'Esta rutina no toca ese día.',
    not_kid: 'Solo los niños ganan estrellas.',
    not_enough: 'No tiene estrellas suficientes.',
    bad_delta: 'Escribe un número distinto de 0, entre -500 y 500.',
    bad_date: 'Solo se pueden marcar hoy y los 7 días anteriores.',
    not_found: 'Ya no existe.',
    too_many_requests: 'Hay demasiados premios pedidos.',
    bad_amount: 'Esa cantidad no vale.',
    money_off: 'La paga está apagada.',
    exchange_off: 'Ahora no se pueden cambiar estrellas por dinero.',
    network: 'Sin conexión con el servidor.',
  };
  return t(map[code ?? ''] ?? err?.message ?? 'Error');
}

/** Admin family state (stars, what was done, the link), loaded on open and after each save. */
function useFamilyState(revision: number) {
  const [st, setSt] = useState<FamilyAdminState | null>(null);
  const [err, setErr] = useState('');
  const reload = () =>
    api
      .family()
      .then((s) => {
        setSt(s);
        setErr('');
      })
      .catch((e) => setErr(errorText(e)));
  useEffect(() => {
    void reload();
  }, [revision]);
  // the preview of unsaved settings draws the same QR as the screens
  useEffect(() => {
    const origin = shareOrigin(st);
    setPreviewFamilyQr(st?.link.exists && st.link.path && origin ? `${origin}${st.link.path}` : null);
  }, [st?.link.path]);
  /** Run an action that answers { state }; false when it failed (the toast says why). */
  const run = async (p: Promise<{ state: FamilyAdminState }>, ok?: string) => {
    try {
      const r = await p;
      setSt(r.state);
      if (ok) toast(ok);
      return true;
    } catch (e) {
      toast(errorText(e), 'error');
      return false;
    }
  };
  return { st, setSt, err, reload, run };
}
export type FamilyStateApi = ReturnType<typeof useFamilyState>;

/** Round avatar with the member's colour ring. */
export function Avatar({ m, size = 34 }: { m: Pick<FamilyMember, 'avatar' | 'color' | 'photo'>; size?: number }) {
  return (
    <span class="fam-avatar" style={{ '--mc': m.color, width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.55)}px` } as any} aria-hidden="true">
      <AvatarFace m={m} />
    </span>
  );
}

export function FamilySection(props: SectionProps) {
  const { full, setFull, cfg, go } = props;
  const f = full.family;
  const [tab, setTabRaw] = useState<Tab>(() => tabFromHash() ?? 'members');
  const fam = useFamilyState(props.saved.revision);
  useEffect(() => {
    const on = () => {
      const x = tabFromHash();
      if (x) setTabRaw(x);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // the row slides sideways where it does not fit: the open tab is always in sight
  const tabsRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabsRow.current;
    const on = row?.querySelector<HTMLElement>('.is-active');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [tab]);
  const setTab = (x: Tab) => {
    setTabRaw(x);
    history.replaceState(null, '', `${location.pathname}${location.search}#/family/fam-${x}`);
    // (replaceState says nothing: the menu marks the entry of this tab)
    window.dispatchEvent(new Event('marco:place'));
  };
  // the screen shows the family already: a kids layout, or a card of the family on a Custom screen
  const kidsLayout = (KIDS_PRESETS as readonly string[]).includes(cfg.layout.preset)
    || (cfg.layout.preset === 'canvas' && canvasCards(cfg.canvas?.items).some((it) => !it.hidden && CANVAS_KINDS[it.kind]?.family));

  return (
    <>
      <PageHeader title={t('Familia')} pin={`fam-${tab}`} desc={t('Rutinas con estrellas para los niños, premios y el menú de la semana, en los diseños para niños de la pantalla.')} />
      <Card id="fam-on" scope="global">
        <ToggleRow
          label={t('Mostrar la familia en las pantallas')}
          hint={t('Cada niño ve sus rutinas de hoy y las marca desde el móvil o tocando la pantalla. Al terminarlas gana estrellas que puede cambiar por premios.')}
          checked={f.enabled}
          onChange={(v) => setFull((d) => void (d.family.enabled = v))}
        />
        {f.enabled && !kidsLayout && (
          <Callout>
            {t('Para verlo en {name}, elige el estilo Niños en Diseño.', { name: cfg.screen.name })}{' '}
            <button type="button" class="link-btn" onClick={() => go('layout/layout-kids')}>
              {t('Ver diseños para niños')}
            </button>
          </Callout>
        )}
      </Card>
      <div class="fam-tabs" ref={tabsRow}>
        <nav class="fam-tabs__row" aria-label={t('Familia')}>
          {tabs().map((x) => (
            <a
              key={x.id}
              href={`#/family/fam-${x.id}`}
              class={x.id === tab ? 'is-active' : ''}
              aria-current={x.id === tab ? 'page' : undefined}
              onClick={(e) => {
                // (a new tab or window follows the address)
                if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                setTab(x.id);
              }}
            >
              <Icon name={x.icon} size={15} />
              {t(x.label)}
            </a>
          ))}
        </nav>
      </div>
      {/* #53: rewards a kid asked for from a phone wait for a grown-up (the list is in Premios) */}
      {tab !== 'rewards' && (fam.st?.requests?.length ?? 0) > 0 && (
        <Callout>
          {t('Premios pedidos: {n}', { n: fam.st?.requests?.length ?? 0 })}{' '}
          <button type="button" class="link-btn" onClick={() => setTab('rewards')}>
            {t('Revisar')}
          </button>
        </Callout>
      )}
      {tab !== 'money' && (fam.st?.money?.requests.length ?? 0) > 0 && (
        <Callout>
          {t('Piden cambiar estrellas por dinero: {n}', { n: fam.st?.money?.requests.length ?? 0 })}{' '}
          <button type="button" class="link-btn" onClick={() => setTab('money')}>
            {t('Revisar')}
          </button>
        </Callout>
      )}
      {tab === 'members' && <MembersTab {...props} />}
      {tab === 'routines' && <RoutinesTab {...props} fam={fam} />}
      {tab === 'rewards' && <RewardsTab {...props} fam={fam} />}
      {tab === 'money' && <MoneyTab {...props} fam={fam} />}
      {tab === 'timetable' && <TimetableTab {...props} />}
      {tab === 'shifts' && <ShiftsTab {...props} />}
      {tab === 'bins' && <BinsTab {...props} />}
      {tab === 'access' && <AccessTab {...props} fam={fam} />}
    </>
  );
}

/* ------------------------------------------------------------------ Miembros */

function MembersTab({ full, setFull, errors }: SectionProps) {
  const f = full.family;
  const sources = allSourceOptions(full, { includeDisabled: true });
  const calOptions = [{ value: '', label: t('Ninguno') }, ...sources.map((o) => ({ value: o.id, label: `${o.emoji ? `${o.emoji} ` : ''}${o.name}` }))];
  const atMax = f.members.length >= MAX_MEMBERS;
  const goalOptions = [{ value: '', label: t('Sin meta') }, ...f.rewards.map((w) => ({ value: w.id, label: `${w.emoji} ${w.title || t('Premio')} · ${w.cost} ⭐` }))];
  const upd = (id: string, fn: (m: FamilyMember) => void) =>
    setFull((d) => {
      const m = d.family.members.find((x) => x.id === id);
      if (m) fn(m);
    });
  const add = () =>
    setFull((d) => {
      const used = new Set(d.family.members.map((m) => m.color));
      const color = PASTELS.find((c) => !used.has(c)) ?? PASTELS[d.family.members.length % PASTELS.length];
      d.family.members.push({ id: uid('m'), name: '', color, avatar: '🙂', kid: true, calendarId: null });
    });
  const remove = async (m: FamilyMember) => {
    const n = f.chores.filter((h) => !h.kind && h.memberId === m.id).length;
    const ok = await confirmDialog({
      title: t('¿Quitar a {name}?', { name: m.name || t('esta persona') }),
      body: n ? t('También se borran sus rutinas ({n}).', { n }) : undefined,
      confirm: t('Quitar'),
      danger: true,
    });
    if (!ok) return;
    setFull((d) => {
      d.family.members = d.family.members.filter((x) => x.id !== m.id);
      d.family.chores = d.family.chores.flatMap((h) => {
        if (!h.kind) return h.memberId === m.id ? [] : [h];
        // a shared chore (#53) goes on without them; a turn left with one person becomes that person's routine
        const ids = (h.memberIds ?? []).filter((x) => x !== m.id);
        if (!ids.length) return [];
        if (h.kind === 'turns' && ids.length < 2) {
          const { kind: _k, memberIds: _m, ...own } = h;
          return [{ ...own, memberId: ids[0] }];
        }
        return [{ ...h, memberIds: ids, memberId: ids.includes(h.memberId) ? h.memberId : ids[0] }];
      });
      if (d.family.shifts) d.family.shifts.people = d.family.shifts.people.filter((x) => x.memberId !== m.id);
      if (d.family.timetable) d.family.timetable.kids = d.family.timetable.kids.filter((x) => x.memberId !== m.id);
      for (const s of d.screens) if (s.family?.memberIds) s.family.memberIds = s.family.memberIds.filter((x) => x !== m.id);
    });
  };

  return (
    <Card
      id="fam-members"
      scope="global"
      title={t('Miembros')}
      icon="users"
      desc={t('Hasta 6 personas. Los niños ganan estrellas con sus rutinas; los adultos pueden tener rutinas sin estrellas.')}
      actions={
        <Button size="sm" variant="primary" icon="plus" disabled={atMax} onClick={add}>
          {t('Añadir miembro')}
        </Button>
      }
    >
      {f.members.length === 0 ? (
        <Empty icon="users" title={t('Todavía no hay nadie')}>
          {t('Añade a cada persona de la casa con su nombre, un emoji o una foto y un color.')}
        </Empty>
      ) : (
        <ul class="fam-members">
          {f.members.map((m, i) => {
            const nameErr = errors[`fam.m.${m.id}.name`];
            return (
              <li class="fam-member" key={m.id} style={{ '--mc': m.color } as any}>
                <div class="fam-member__avatar">
                  <MemberAvatarPicker m={m} onChange={(patch) => upd(m.id, (x) => void Object.assign(x, patch))} />
                </div>
                <div class="fam-member__main">
                  <div class="fam-member__row">
                    <TextInput
                      class="fam-member__name"
                      value={m.name}
                      maxLength={30}
                      placeholder={t('Nombre')}
                      error={!!nameErr}
                      aria-label={t('Nombre')}
                      onValue={(v) => upd(m.id, (x) => void (x.name = v))}
                    />
                    <ReorderButtons index={i} count={f.members.length} onMove={(a, b) => setFull((d) => void (d.family.members = moveItem(d.family.members, a, b)))} />
                    <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => void remove(m)}>
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                  {nameErr && <span class="field__error">{t(nameErr)}</span>}
                  <div class="fam-swatches" role="group" aria-label={t('Color')}>
                    {PASTELS.map((c) => (
                      <button
                        type="button"
                        class={`swatch swatch--lg ${m.color === c ? 'is-active' : ''}`}
                        style={{ background: c }}
                        aria-label={c}
                        aria-pressed={m.color === c}
                        onClick={() => upd(m.id, (x) => void (x.color = c))}
                      />
                    ))}
                    <ColorPicker compact value={PASTELS.includes(m.color) ? null : m.color} onChange={(v) => v && upd(m.id, (x) => void (x.color = v.toLowerCase()))} error={!!errors[`fam.m.${m.id}.color`]} />
                  </div>
                  <div class="fam-member__opts">
                    <label class="mini-toggle">
                      <Toggle
                        size="sm"
                        checked={m.kid}
                        onChange={(v) =>
                          upd(m.id, (x) => {
                            x.kid = v;
                            if (!v) delete x.goal;
                          })
                        }
                      />
                      <span>{t('Es un niño o niña (gana estrellas)')}</span>
                    </label>
                    <div class="fam-member__cal">
                      <span class="muted small">{t('Calendario')}</span>
                      <Select value={m.calendarId ?? ''} options={calOptions} onChange={(v) => upd(m.id, (x) => void (x.calendarId = v || null))} />
                    </div>
                    {/* #53: the reward this kid saves for */}
                    {m.kid && f.rewards.length > 0 && (
                      <div class="fam-member__cal">
                        <span class="muted small">{t('Ahorra para')}</span>
                        <Select
                          value={m.goal && f.rewards.some((w) => w.id === m.goal) ? m.goal : ''}
                          options={goalOptions}
                          onChange={(v) =>
                            upd(m.id, (x) => {
                              if (v) x.goal = v;
                              else delete x.goal;
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {atMax ? (
        <p class="muted small">{t('Máximo 6 personas.')}</p>
      ) : (
        <p class="muted small">{t('El calendario es opcional: sus eventos llevan su foto o su emoji en el diseño Familia.')}</p>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ Rutinas */

/** Done chores of a date in the admin state (`choreId|memberId`: a routine moved to someone else starts undone). */
const doneOn = (st: FamilyAdminState | null, date: string, skip = false) =>
  new Set((st?.completions ?? []).filter((c) => c.date === date && !!c.skip === skip).map((c) => `${c.choreId}|${c.memberId}`));

function RoutinesTab({ full, setFull, saved, errors, fam }: SectionProps & { fam: FamilyStateApi }) {
  const f = full.family;
  const [only, setOnly] = useState('');
  const [copying, setCopying] = useState<FamilyChore | null>(null);
  const wd = weekdayNames('narrow');
  const shown = f.members.filter((m) => !only || m.id === only);
  const atMax = f.chores.length >= MAX_CHORES;
  const upd = (id: string, fn: (h: FamilyChore) => void) =>
    setFull((d) => {
      const h = d.family.chores.find((x) => x.id === id);
      if (h) fn(h);
    });
  const add = (memberId: string, x?: Partial<FamilyChore>) =>
    setFull((d) => {
      if (d.family.chores.length >= MAX_CHORES) return;
      d.family.chores.push({ id: uid('h'), memberId, title: '', emoji: '⭐', days: [], slot: 'any', points: 1, enabled: true, ...x });
    });
  const addExamples = (memberId: string) =>
    setFull((d) => {
      for (const e of EXAMPLE_CHORES) {
        if (d.family.chores.length >= MAX_CHORES) break;
        d.family.chores.push({ id: uid('h'), memberId, title: t(e.title), emoji: e.emoji, days: [...e.days], slot: e.slot, points: 1, enabled: true });
      }
    });
  /** Independent copies of a routine for other people (#53): each one is edited, ticked and earns stars on its own. */
  const copyTo = (src: FamilyChore, memberIds: string[]) =>
    setFull((d) => {
      for (const memberId of memberIds) {
        if (d.family.chores.length >= MAX_CHORES) break;
        const copy: FamilyChore = { ...src, days: [...src.days], id: uid('h'), memberId };
        // after that person's last routine, so it shows at the end of their list
        let at = -1;
        d.family.chores.forEach((h, i) => void (h.memberId === memberId && (at = i)));
        d.family.chores.splice(at < 0 ? d.family.chores.length : at + 1, 0, copy);
      }
    });
  const move = (id: string, dir: -1 | 1) =>
    setFull((d) => {
      const list = d.family.chores;
      const i = list.findIndex((x) => x.id === id);
      let j = i + dir;
      // within the same list: one person's routines, or the shared chores
      const same = (h: FamilyChore) => (list[i].kind ? !!h.kind : !h.kind && h.memberId === list[i].memberId);
      while (j >= 0 && j < list.length && !same(list[j])) j += dir;
      if (i >= 0 && j >= 0 && j < list.length) d.family.chores = moveItem(list, i, j);
    });

  if (!f.members.length) {
    return (
      <Card id="fam-routines" title={t('Rutinas')} icon="checklist" scope="global">
        <Empty icon="users" title={t('Primero añade a la familia')}>
          {t('Las rutinas son de cada persona. Añade miembros en la pestaña Miembros.')}
        </Empty>
      </Card>
    );
  }

  return (
    <div id="fam-routines" class="fam-stack">
      {f.members.length > 1 && (
        <div class="fam-filter">
          <button type="button" class={`pill ${!only ? 'is-on' : ''}`} onClick={() => setOnly('')}>
            {t('Todos')}
          </button>
          {f.members.map((m) => (
            <button type="button" class={`pill ${only === m.id ? 'is-on' : ''}`} onClick={() => setOnly(m.id)}>
              <Avatar m={m} size={20} /> {m.name || t('Sin nombre')}
            </button>
          ))}
        </div>
      )}
      {atMax && <Callout kind="warn">{t('Has llegado al máximo de 80 rutinas.')}</Callout>}
      <StarEmojis chores={f.chores} setFull={setFull} />
      {shown.map((m) => {
        const mine = f.chores.filter((h) => !h.kind && h.memberId === m.id);
        const stars = f.showPoints && m.kid;
        return (
          <Card
            key={m.id}
            scope="global"
            class="fam-group"
            title={
              <span class="fam-group__title">
                <Avatar m={m} size={30} />
                {m.name || t('Sin nombre')}
              </span>
            }
            desc={mine.length ? t('{n} rutinas', { n: mine.length }) : undefined}
            actions={
              <Button size="sm" icon="plus" disabled={atMax} onClick={() => add(m.id)}>
                {t('Añadir rutina')}
              </Button>
            }
          >
            <TodayChecks member={m} saved={saved} fam={fam} />
            {mine.length === 0 ? (
              <div class="fam-empty-row">
                <span class="muted small">{t('Sin rutinas todavía.')}</span>
                <Button size="sm" variant="ghost" icon="wand" disabled={atMax} onClick={() => addExamples(m.id)}>
                  {t('Añadir rutinas de ejemplo')}
                </Button>
              </div>
            ) : (
              <ul class="fam-chores">
                {mine.map((h, k) => {
                  const titleErr = errors[`fam.h.${h.id}.title`];
                  return (
                    <li class={`fam-chore ${h.enabled ? '' : 'is-off'}`} key={h.id}>
                      <div class="fam-chore__top">
                        <EmojiPicker value={h.emoji} onChange={(v) => upd(h.id, (x) => void (x.emoji = v || '⭐'))} />
                        <TextInput
                          class="fam-chore__title"
                          value={h.title}
                          maxLength={60}
                          placeholder={t('Ej.: Lavarse los dientes')}
                          error={!!titleErr}
                          aria-label={t('Rutina')}
                          onValue={(v) => upd(h.id, (x) => void ((x.emoji = emojiForTitle(x.emoji, x.title, v)), (x.title = v)))}
                        />
                        <div class="fam-chore__slot">
                          <Select value={h.slot} options={SLOTS.map((s) => ({ value: s.id, label: `${s.emoji} ${t(s.label)}` }))} onChange={(v) => upd(h.id, (x) => void (x.slot = v))} />
                        </div>
                        {stars && (
                          <div class="fam-chore__pts" title={t('Estrellas')}>
                            <NumberInput value={h.points} min={0} max={20} suffix="⭐" error={!!errors[`fam.h.${h.id}.points`]} onValue={(v) => upd(h.id, (x) => void (x.points = v))} />
                          </div>
                        )}
                      </div>
                      <div class="fam-chore__bottom">
                        <button type="button" class={`pill pill--sm ${h.days.length ? '' : 'is-on'}`} onClick={() => upd(h.id, (x) => void (x.days = []))}>
                          {t('Todos los días')}
                        </button>
                        <WeekdayPicker labels={wd} value={h.days} onChange={(v) => upd(h.id, (x) => void (x.days = v.length === 7 ? [] : v))} />
                        <span class="fam-chore__spacer" />
                        <label class="mini-toggle" title={h.enabled ? t('Activa') : t('En pausa')}>
                          <Toggle size="sm" checked={h.enabled} onChange={(v) => upd(h.id, (x) => void (x.enabled = v))} />
                          <span class="hide-xs">{h.enabled ? t('Activa') : t('En pausa')}</span>
                        </label>
                        <div class="reorder">
                          <button type="button" class="icon-btn" disabled={k === 0} onClick={() => move(h.id, -1)} aria-label={t('Subir')} title={t('Subir')}>
                            <Icon name="up" size={14} />
                          </button>
                          <button type="button" class="icon-btn" disabled={k === mine.length - 1} onClick={() => move(h.id, 1)} aria-label={t('Bajar')} title={t('Bajar')}>
                            <Icon name="down" size={14} />
                          </button>
                        </div>
                        {f.members.length > 1 && (
                          <button type="button" class="icon-btn" disabled={atMax} aria-label={t('Copiar a otras personas')} title={t('Copiar a otras personas')} onClick={() => setCopying(h)}>
                            <Icon name="copy" size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          class="icon-btn icon-btn--danger"
                          aria-label={t('Eliminar')}
                          title={t('Eliminar')}
                          onClick={() => setFull((d) => void (d.family.chores = d.family.chores.filter((x) => x.id !== h.id)))}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                      {titleErr && <span class="field__error">{t(titleErr)}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}
      {!only && <SharedChores {...{ full, setFull, saved, errors, fam }} move={move} copy={setCopying} />}
      {copying && (
        <CopyRoutineDialog
          chore={copying}
          members={f.members.filter((m) => m.id !== copying.memberId)}
          room={MAX_CHORES - f.chores.length}
          onClose={() => setCopying(null)}
          onCopy={(ids) => {
            copyTo(copying, ids);
            setCopying(null);
            toast(t('Copiada. Cada copia se cambia por separado; guarda para que se vea en las pantallas.'));
          }}
        />
      )}
    </div>
  );
}

/** How long a chore that comes back after it is done waits (minutes). */
const AGAIN_OPTIONS = [15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080];
const againLabel = (min: number) => (min < 60 ? t('{n} min', { n: min }) : min < 1440 ? t('{n} h', { n: min / 60 }) : min === 1440 ? t('1 día') : min === 10080 ? t('1 semana') : t('{n} días', { n: min / 1440 }));

/**
 * Chores (#53), apart from the routines and without a time of day: one person's, taken in turns (the turn moves on
 * when it is done) or up for grabs (optional, the first to do it gets the stars); on their days, again after they are
 * done, or once. Config like the routines; today's lines tick them, skip them and give turns (saved config, live
 * state).
 */
function SharedChores({ full, setFull, saved, errors, fam, move, copy }: Pick<SectionProps, 'full' | 'setFull' | 'saved' | 'errors'> & { fam: FamilyStateApi; move: (id: string, dir: -1 | 1) => void; copy: (h: FamilyChore) => void }) {
  const f = full.family;
  const wd = weekdayNames('narrow');
  const atMax = f.chores.length >= MAX_CHORES;
  const shared = f.chores.filter((h) => h.kind);
  const kids = f.members.filter((m) => m.kid);
  const today = todayIn(full.datetime?.timezone);
  const upd = (id: string, fn: (h: FamilyChore) => void) =>
    setFull((d) => {
      const h = d.family.chores.find((x) => x.id === id);
      if (h) fn(h);
    });
  const add = (kind: 'solo' | 'turns' | 'grabs') =>
    setFull((d) => {
      if (d.family.chores.length >= MAX_CHORES) return;
      const pool = d.family.members.filter((m) => m.kid);
      const ids = (pool.length >= 2 ? pool : d.family.members).map((m) => m.id);
      const emoji = kind === 'turns' ? '🔁' : kind === 'grabs' ? '🙋' : '🧹';
      d.family.chores.push({
        id: uid('h'), memberId: ids[0], title: '', emoji, days: [], slot: 'any', points: 1, enabled: true, kind, from: today,
        ...(kind === 'solo' ? {} : { memberIds: ids }),
      });
    });
  const setKind = (h: FamilyChore, kind: 'solo' | 'turns' | 'grabs') =>
    upd(h.id, (x) => {
      if (kind === 'solo') delete x.memberIds;
      else if (!x.memberIds || x.memberIds.length < 2) {
        const pool = f.members.filter((m) => m.kid);
        x.memberIds = (pool.length >= 2 ? pool : f.members).map((m) => m.id);
        if (!x.memberIds.includes(x.memberId)) x.memberId = x.memberIds[0];
      }
      x.kind = kind;
    });
  const setRepeat = (h: FamilyChore, repeat: 'days' | 'done' | 'once') =>
    upd(h.id, (x) => {
      delete x.again;
      delete x.ready;
      delete x.date;
      delete x.from;
      if (repeat === 'days') {
        delete x.repeat;
        x.from = today;
      } else x.repeat = repeat;
      if (repeat === 'done') {
        x.again = 0;
        delete x.due;
      }
      if (repeat === 'once') x.date = today;
    });
  const setPeople = (h: FamilyChore, id: string) =>
    upd(h.id, (x) => {
      if (x.kind === 'solo') {
        x.memberId = id;
        return;
      }
      const cur = new Set(x.memberIds ?? []);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      // in the family's order; who starts stays when still there
      x.memberIds = f.members.map((m) => m.id).filter((m) => cur.has(m));
      if (!x.memberIds.includes(x.memberId) && x.memberIds.length) x.memberId = x.memberIds[0];
    });
  const name = (id: string) => f.members.find((m) => m.id === id)?.name || t('Sin nombre');
  const comeBack = (h: FamilyChore) => (h.ready === 'parent' ? 'parent' : h.again ? 'later' : 'now');
  return (
    <Card
      id="fam-shared"
      scope="global"
      title={t('Tareas de casa')}
      icon="checklist"
      desc={t('Aparte de las rutinas y sin hora del día. De una persona; por turnos, que pasan cuando alguien la hace; o para quien quiera, opcional, con las estrellas para el primero que la hace.')}
      actions={
        <div class="row-actions">
          <Button size="sm" icon="plus" disabled={atMax} onClick={() => add('solo')}>
            {t('De una persona')}
          </Button>
          {f.members.length > 1 && (
            <Button size="sm" icon="plus" disabled={atMax} onClick={() => add('turns')}>
              {t('Por turnos')}
            </Button>
          )}
          <Button size="sm" icon="plus" disabled={atMax} onClick={() => add('grabs')}>
            {t('Para quien quiera')}
          </Button>
        </div>
      }
    >
      <SharedToday saved={saved} fam={fam} />
      {shared.length === 0 ? (
        <p class="muted small">{t('Ninguna todavía. Por ejemplo: vaciar el lavavajillas por turnos, o regar las plantas para quien quiera.')}</p>
      ) : (
        <ul class="fam-chores">
          {shared.map((h, k) => {
            const ids = h.kind === 'solo' ? [h.memberId] : h.memberIds ?? [];
            const pplErr = errors[`fam.h.${h.id}.memberIds`];
            const repeat = h.repeat ?? 'days';
            const kinds = [
              { value: 'solo' as const, label: t('De una persona') },
              ...(f.members.length > 1 ? [{ value: 'turns' as const, label: t('Por turnos') }] : []),
              { value: 'grabs' as const, label: t('Para quien quiera') },
            ];
            return (
              <li class={`fam-chore ${h.enabled ? '' : 'is-off'}`} key={h.id}>
                <div class="fam-chore__top">
                  <EmojiPicker value={h.emoji} onChange={(v) => upd(h.id, (x) => void (x.emoji = v || '⭐'))} />
                  <TextInput
                    class="fam-chore__title"
                    value={h.title}
                    maxLength={60}
                    placeholder={h.kind === 'grabs' ? t('Ej.: Regar las plantas') : t('Ej.: Vaciar el lavavajillas')}
                    error={!!errors[`fam.h.${h.id}.title`]}
                    aria-label={t('Tarea')}
                    onValue={(v) => upd(h.id, (x) => void ((x.emoji = emojiForTitle(x.emoji, x.title, v)), (x.title = v)))}
                  />
                  {f.showPoints && (
                    <div class="fam-chore__pts" title={t('Estrellas')}>
                      <NumberInput value={h.points} min={0} max={20} suffix="⭐" error={!!errors[`fam.h.${h.id}.points`]} onValue={(v) => upd(h.id, (x) => void (x.points = v))} />
                    </div>
                  )}
                </div>
                <div class="fam-chore__bottom">
                  <Segmented size="sm" value={h.kind as 'solo' | 'turns' | 'grabs'} options={kinds} onChange={(v) => setKind(h, v)} />
                  <span class="muted small">{h.kind === 'turns' ? t('Por orden:') : h.kind === 'grabs' ? t('Pueden hacerla:') : t('Quién:')}</span>
                  {f.members.map((m) => (
                    <button type="button" class={`pill pill--sm ${ids.includes(m.id) ? 'is-on' : ''}`} aria-pressed={ids.includes(m.id)} onClick={() => setPeople(h, m.id)}>
                      <Avatar m={m} size={16} /> {m.name || t('Sin nombre')}
                    </button>
                  ))}
                  {h.kind === 'turns' && ids.length >= 2 && (
                    <label class="fam-shared__start">
                      <span class="muted small">{t('Empieza')}</span>
                      <Select value={h.memberId} options={ids.map((id) => ({ value: id, label: name(id) }))} onChange={(v) => upd(h.id, (x) => void (x.memberId = v))} />
                    </label>
                  )}
                </div>
                <div class="fam-chore__bottom">
                  <span class="muted small">{t('Se repite')}</span>
                  <Segmented
                    size="sm"
                    value={repeat}
                    options={[
                      { value: 'days', label: t('En sus días') },
                      { value: 'done', label: t('Al hacerla') },
                      { value: 'once', label: t('Una vez') },
                    ]}
                    onChange={(v) => setRepeat(h, v as 'days' | 'done' | 'once')}
                  />
                  {repeat === 'once' ? (
                    <input class={`input ${errors[`fam.h.${h.id}.date`] ? 'is-invalid' : ''}`} type="date" aria-label={t('Día')} value={h.date ?? ''} onInput={(e) => upd(h.id, (x) => void (x.date = e.currentTarget.value))} />
                  ) : (
                    <>
                      <button type="button" class={`pill pill--sm ${h.days.length ? '' : 'is-on'}`} onClick={() => upd(h.id, (x) => void (x.days = []))}>
                        {t('Todos los días')}
                      </button>
                      <WeekdayPicker labels={wd} value={h.days} onChange={(v) => upd(h.id, (x) => void (x.days = v.length === 7 ? [] : v))} />
                    </>
                  )}
                  {repeat === 'done' ? (
                    <label class="fam-shared__start">
                      <span class="muted small">{t('Vuelve')}</span>
                      <Select
                        value={comeBack(h) === 'later' ? String(h.again) : comeBack(h)}
                        options={[
                          { value: 'now', label: t('Al momento') },
                          ...AGAIN_OPTIONS.map((m) => ({ value: String(m), label: t('Al cabo de {time}', { time: againLabel(m) }) })),
                          ...(h.again && !AGAIN_OPTIONS.includes(h.again) ? [{ value: String(h.again), label: t('Al cabo de {time}', { time: againLabel(h.again) }) }] : []),
                          { value: 'parent', label: t('Cuando un adulto diga') },
                        ]}
                        onChange={(v) =>
                          upd(h.id, (x) => {
                            if (v === 'parent') {
                              x.ready = 'parent';
                              delete x.again;
                            } else {
                              delete x.ready;
                              x.again = v === 'now' ? 0 : Number(v);
                            }
                          })
                        }
                      />
                    </label>
                  ) : h.kind === 'grabs' ? null : (
                    <label class="fam-shared__start">
                      <span class="muted small">{t('Antes de las')}</span>
                      <input class={`input input--time ${errors[`fam.h.${h.id}.due`] ? 'is-invalid' : ''}`} type="time" value={h.due ?? ''} onInput={(e) => upd(h.id, (x) => void (e.currentTarget.value ? (x.due = e.currentTarget.value) : delete x.due))} />
                    </label>
                  )}
                </div>
                <div class="fam-chore__bottom">
                  <span class="fam-chore__spacer" />
                  <label class="mini-toggle" title={h.enabled ? t('Activa') : t('En pausa')}>
                    <Toggle size="sm" checked={h.enabled} onChange={(v) => upd(h.id, (x) => void (x.enabled = v))} />
                    <span class="hide-xs">{h.enabled ? t('Activa') : t('En pausa')}</span>
                  </label>
                  <div class="reorder">
                    <button type="button" class="icon-btn" disabled={k === 0} onClick={() => move(h.id, -1)} aria-label={t('Subir')} title={t('Subir')}>
                      <Icon name="up" size={14} />
                    </button>
                    <button type="button" class="icon-btn" disabled={k === shared.length - 1} onClick={() => move(h.id, 1)} aria-label={t('Bajar')} title={t('Bajar')}>
                      <Icon name="down" size={14} />
                    </button>
                  </div>
                  {h.kind === 'solo' && f.members.length > 1 && (
                    <button type="button" class="icon-btn" disabled={atMax} aria-label={t('Copiar a otras personas')} title={t('Copiar a otras personas')} onClick={() => copy(h)}>
                      <Icon name="copy" size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    class="icon-btn icon-btn--danger"
                    aria-label={t('Eliminar')}
                    title={t('Eliminar')}
                    onClick={() => setFull((d) => void (d.family.chores = d.family.chores.filter((x) => x.id !== h.id)))}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
                {pplErr && <span class="field__error">{h.kind === 'turns' ? t('Elige al menos dos personas.') : t('Elige al menos una persona.')}</span>}
                {errors[`fam.h.${h.id}.date`] && <span class="field__error">{t('Elige el día.')}</span>}
                {kids.length === 0 && f.showPoints && <span class="muted small">{t('Solo los niños ganan estrellas.')}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/**
 * Today's chores (saved config, live state): whose turn it is, who did what, what comes back when; ticking them by
 * hand, skipping today's, giving the turn to someone and saying one that waits for a grown-up is ready.
 */
function SharedToday({ saved, fam }: { saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, run } = fam;
  const [busy, setBusy] = useState('');
  const sf = saved.family;
  if (!st || !sf) return null;
  const todays = sf.chores.filter((h) => h.kind && h.enabled && st.chores?.[h.id]);
  if (!todays.length) return null;
  const byId = new Map(sf.members.map((m) => [m.id, m]));
  const nameOf = (id: string) => byId.get(id)?.name ?? '';
  const go = async (key: string, p: Promise<{ ok: true; state: FamilyAdminState }>) => {
    setBusy(key);
    await run(p);
    setBusy('');
  };
  const chip = (h: FamilyChore, mid: string, on: boolean, label: string) => {
    const m = byId.get(mid);
    if (!m) return null;
    const key = `${h.id}|${mid}`;
    return (
      <button
        type="button"
        class={`fam-check ${on ? 'is-done' : ''}`}
        style={{ '--mc': m.color } as any}
        aria-pressed={on}
        disabled={busy === key}
        onClick={() => void go(key, api.familyToggle({ choreId: h.id, done: !on, memberId: mid }))}
      >
        <span class="fam-check__box">{on && <Icon name="check" size={12} />}</span>
        <span>{label}</span>
      </button>
    );
  };
  return (
    <div class="fam-today">
      <strong class="small">{t('Hoy')}</strong>
      {todays.map((h) => {
        const x = st.chores![h.id];
        const ids = (h.kind === 'solo' ? [h.memberId] : h.memberIds ?? []).filter((id) => byId.has(id));
        const done = !x.open && !x.skip;
        const status = x.skip
          ? t('Saltada hoy')
          : done
            ? [
                h.kind === 'turns' ? t('Hecha por {name} · ahora le toca a {next}', { name: nameOf(x.turn), next: nameOf(x.next) }) : h.kind === 'grabs' ? t('Hecha por {name}', { name: nameOf(x.turn) }) : t('Hecha'),
                x.readyAt ? t('vuelve a las {time}', { time: fmtTime(x.readyAt) }) : x.waiting ? t('espera a que un adulto diga que vuelve') : '',
              ].filter(Boolean).join(' · ')
            : [h.kind === 'turns' ? t('Le toca a {name}', { name: nameOf(x.turn) }) : '', x.late ? t('Atrasada') : ''].filter(Boolean).join(' · ');
        const action = (key: string, body: { action: 'skip' | 'unskip' | 'turn' | 'ready'; memberId?: string }) => void go(`${h.id}|${key}`, api.familyChore({ choreId: h.id, ...body }));
        return (
          <div class="fam-shared__today" key={h.id}>
            <span class="fam-shared__name">
              {h.emoji} {h.title || t('Sin nombre')}
            </span>
            {status && <span class={`muted small ${x.late && x.open ? 'fam-late' : ''}`}>{status}</span>}
            <div class="fam-today__list">
              {done
                ? chip(h, x.turn, true, nameOf(x.turn))
                : x.open && h.kind !== 'grabs'
                  ? chip(h, x.turn, false, nameOf(x.turn))
                  : x.open
                    ? ids.map((id) => chip(h, id, false, nameOf(id)))
                    : null}
              {x.open && (
                <Button size="sm" variant="ghost" icon="redo" disabled={busy === `${h.id}|skip`} onClick={() => action('skip', { action: 'skip' })}>
                  {h.kind === 'turns' ? t('Saltar este turno') : t('Saltar hoy')}
                </Button>
              )}
              {x.skip && (
                <Button size="sm" variant="ghost" icon="undo" disabled={busy === `${h.id}|unskip`} onClick={() => action('unskip', { action: 'unskip' })}>
                  {t('No saltar')}
                </Button>
              )}
              {x.waiting && (
                <Button size="sm" variant="ghost" icon="check" disabled={busy === `${h.id}|ready`} onClick={() => action('ready', { action: 'ready' })}>
                  {t('Ya puede hacerse otra vez')}
                </Button>
              )}
              {h.kind === 'turns' && ids.length > 1 && (
                <label class="fam-shared__start">
                  <span class="muted small">{x.open ? t('Dar el turno a') : t('El siguiente turno para')}</span>
                  <Select
                    value={x.open ? x.turn : x.next}
                    options={ids.map((id) => ({ value: id, label: nameOf(id) }))}
                    onChange={(v) => action('turn', { action: 'turn', memberId: v })}
                  />
                </label>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Pick who else gets a copy of a routine. */
function CopyRoutineDialog({ chore, members, room, onClose, onCopy }: { chore: FamilyChore; members: FamilyMember[]; room: number; onClose: () => void; onCopy: (ids: string[]) => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const over = sel.length > room;
  const flip = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <Modal
      title={t('Copiar “{title}”', { title: `${chore.emoji} ${chore.title || t('Sin nombre')}` })}
      icon="copy"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" disabled={!sel.length || over} onClick={() => onCopy(members.map((m) => m.id).filter((id) => sel.includes(id)))}>
            {t('Copiar')}
          </Button>
        </>
      }
    >
      <p class="muted">{t('Con el mismo horario, días y estrellas. Cada copia es independiente: luego puedes cambiarla sin tocar las demás.')}</p>
      <div class="fam-filter">
        {members.map((m) => (
          <button type="button" class={`pill ${sel.includes(m.id) ? 'is-on' : ''}`} aria-pressed={sel.includes(m.id)} onClick={() => flip(m.id)}>
            <Avatar m={m} size={20} /> {m.name || t('Sin nombre')}
          </button>
        ))}
      </div>
      {over && <Callout kind="warn">{t('Has llegado al máximo de 80 rutinas.')}</Callout>}
    </Modal>
  );
}

/** Today's routines of one member (saved config, as the server sees them) with tick buttons. */
function TodayChecks({ member, saved, fam }: { member: FamilyMember; saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, run } = fam;
  const [busy, setBusy] = useState('');
  if (!st) return null;
  const savedFam = saved.family;
  if (!savedFam?.members.some((m) => m.id === member.id)) {
    return <p class="muted small fam-today__note">{t('Guarda los cambios para marcar las rutinas de hoy.')}</p>;
  }
  // routines of this person (shared chores have their own card)
  const todays = choresForDay(savedFam, st.today, [member.id]).filter((h) => !h.kind);
  if (!todays.length) return <p class="muted small fam-today__note">{t('Hoy no le toca ninguna rutina.')}</p>;
  const done = doneOn(st, st.today);
  // skipped today (#53): not counted, a click on it undoes the skip
  const skipped = doneOn(st, st.today, true);
  const counted = todays.filter((h) => !skipped.has(`${h.id}|${h.memberId}`));
  const n = counted.filter((h) => done.has(`${h.id}|${h.memberId}`)).length;
  return (
    <div class="fam-today">
      <div class="fam-today__head">
        <strong class="small">{t('Hoy')}</strong>
        <div class="fam-bar" style={{ '--mc': member.color, '--pct': `${counted.length ? Math.round((n / counted.length) * 100) : 0}%` } as any}>
          <span />
        </div>
        <span class="small muted">
          {n}/{counted.length}
        </span>
      </div>
      <div class="fam-today__list">
        {todays.map((h) => {
          const on = done.has(`${h.id}|${h.memberId}`);
          const skip = skipped.has(`${h.id}|${h.memberId}`);
          const go = async (key: string, p: Promise<unknown>) => {
            setBusy(key);
            await run(p as Promise<{ ok: true; state: FamilyAdminState }>);
            setBusy('');
          };
          return (
            <span class="fam-check-wrap" key={h.id}>
              <button
                type="button"
                class={`fam-check ${on ? 'is-done' : ''} ${skip ? 'is-skipped' : ''}`}
                style={{ '--mc': member.color } as any}
                aria-pressed={on}
                title={skip ? t('Saltada hoy') : undefined}
                disabled={busy === h.id}
                onClick={() => void go(h.id, api.familyToggle({ choreId: h.id, done: !on }))}
              >
                <span class="fam-check__box">{on && <Icon name="check" size={12} />}</span>
                <span>
                  {h.emoji} {h.title}
                </span>
              </button>
              {!on && (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={skip ? t('No saltar') : t('Saltar hoy')}
                  title={skip ? t('No saltar') : t('Saltar hoy')}
                  disabled={busy === `${h.id}|skip`}
                  onClick={() => void go(`${h.id}|skip`, api.familyChore({ choreId: h.id, action: skip ? 'unskip' : 'skip' }))}
                >
                  <Icon name={skip ? 'undo' : 'redo'} size={14} />
                </button>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Premios */

function RewardsTab({ full, setFull, saved, errors, fam }: SectionProps & { fam: FamilyStateApi }) {
  const f = full.family;
  const atMax = f.rewards.length >= MAX_REWARDS;
  const upd = (id: string, fn: (w: (typeof f.rewards)[number]) => void) =>
    setFull((d) => {
      const w = d.family.rewards.find((x) => x.id === id);
      if (w) fn(w);
    });
  const add = (x?: { title: string; emoji: string; cost: number }) =>
    setFull((d) => {
      if (d.family.rewards.length < MAX_REWARDS) d.family.rewards.push({ id: uid('w'), title: x ? t(x.title) : '', emoji: x?.emoji ?? '🎁', cost: x?.cost ?? 10 });
    });
  const examples = EXAMPLE_REWARDS.filter((x) => !f.rewards.some((w) => w.title === t(x.title) || w.title === x.title));

  return (
    <div id="fam-rewards" class="fam-stack">
      <Card scope="global" title={t('Estrellas')} icon="star" desc={t('Cada rutina hecha suma sus estrellas al niño o niña.')}>
        <ToggleRow label={t('Mostrar estrellas')} hint={t('En las pantallas y en el móvil. Sin estrellas, las rutinas siguen funcionando.')} checked={f.showPoints} onChange={(v) => setFull((d) => void (d.family.showPoints = v))} />
        <ToggleRow
          label={t('Permitir canjear premios desde el móvil')}
          hint={t('Si está apagado, los premios se canjean aquí, en el panel.')}
          checked={f.allowRedeemFromPhone}
          onChange={(v) => setFull((d) => void (d.family.allowRedeemFromPhone = v))}
        />
        {/* #53: stored only when on */}
        <ToggleRow
          label={t('Permitir canjear premios en la pantalla')}
          hint={t('En una pantalla táctil con la tarjeta Premios en «Todos los premios»: se toca un premio, se elige quién y se confirma. Cualquiera que esté delante de la pantalla puede hacerlo.')}
          checked={f.allowRedeemOnScreen === true}
          onChange={(v) => setFull((d) => {
            if (v) d.family.allowRedeemOnScreen = true;
            else delete d.family.allowRedeemOnScreen;
          })}
        />
        {/* #53: on unless turned off, stored only when off */}
        <ToggleRow
          label={t('Permitir pedir premios desde el móvil')}
          hint={t('Un niño con estrellas suficientes pide un premio desde su móvil o la página familiar. No se quita nada hasta que un adulto lo aprueba aquí, o en la página familiar si allí se puede canjear.')}
          checked={f.allowRewardRequests !== false}
          onChange={(v) => setFull((d) => {
            if (v) delete d.family.allowRewardRequests;
            else d.family.allowRewardRequests = false;
          })}
        />
      </Card>
      <RequestsCard saved={saved} fam={fam} />
      <Card
        scope="global"
        title={t('Premios')}
        icon="star"
        desc={t('Lo que se puede conseguir con estrellas. Hasta 20 premios.')}
        actions={
          <Button size="sm" variant="primary" icon="plus" disabled={atMax} onClick={() => add()}>
            {t('Añadir premio')}
          </Button>
        }
      >
        {f.rewards.length === 0 && (
          <Empty icon="star" title={t('Sin premios')}>
            {t('Añade alguno o usa los ejemplos de abajo.')}
          </Empty>
        )}
        {f.rewards.length > 0 && (
          <ul class="fam-rewards">
            {f.rewards.map((w) => (
              <li class="fam-reward" key={w.id}>
                <EmojiPicker value={w.emoji} onChange={(v) => upd(w.id, (x) => void (x.emoji = v || '🎁'))} />
                <TextInput class="fam-reward__title" value={w.title} maxLength={60} placeholder={t('Ej.: Elegir la cena del sábado')} error={!!errors[`fam.w.${w.id}.title`]} aria-label={t('Premio')} onValue={(v) => upd(w.id, (x) => void (x.title = v))} />
                <div class="fam-reward__cost" title={t('Cuesta')}>
                  <NumberInput value={w.cost} min={1} max={500} suffix="⭐" error={!!errors[`fam.w.${w.id}.cost`]} onValue={(v) => upd(w.id, (x) => void (x.cost = v))} />
                </div>
                <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Eliminar')} title={t('Eliminar')} onClick={() =>
                    setFull((d) => {
                      d.family.rewards = d.family.rewards.filter((x) => x.id !== w.id);
                      // a goal of this reward goes with it (#53)
                      for (const m of d.family.members) if (m.goal === w.id) delete m.goal;
                    })
                  }
                >
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {examples.length > 0 && !atMax && (
          <div class="quick-add">
            <span class="muted small">{t('Añadir rápido:')}</span>
            {examples.map((x) => (
              <button type="button" class="pill" onClick={() => add(x)}>
                {x.emoji} {t(x.title)} · {x.cost} ⭐
              </button>
            ))}
          </div>
        )}
      </Card>
      <StarsCard saved={saved} fam={fam} />
      <HistoryCard saved={saved} fam={fam} />
    </div>
  );
}

/** Balance of each saved kid, +1 / −1 / adjust / redeem (live, no save needed). */
function StarsCard({ saved, fam }: { saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, run, err } = fam;
  const [adjust, setAdjust] = useState<FamilyMember | null>(null);
  const [busy, setBusy] = useState('');
  const kids = (saved.family?.members ?? []).filter((m) => m.kid);
  const rewards = saved.family?.rewards ?? [];
  const act = async (key: string, p: () => Promise<{ state: FamilyAdminState }>, ok?: string) => {
    setBusy(key);
    await run(p(), ok);
    setBusy('');
  };
  const redeem = async (m: FamilyMember) => {
    if (!rewards.length) return toast(t('Añade premios y guarda primero.'), 'error');
    const rid = await choiceDialog({
      title: t('¿Qué premio canjea {name}?', { name: m.name }),
      closeX: true,
      choices: rewards.map((w) => ({ value: w.id, label: `${w.emoji} ${w.title} · ${w.cost} ⭐`, kind: 'default' as const })),
    });
    if (!rid) return;
    const w = rewards.find((x) => x.id === rid)!;
    setBusy(`r-${m.id}`);
    try {
      const r = await api.familyRedeem({ rewardId: rid, memberId: m.id });
      fam.setSt(r.state);
      toast(t('Canjeado: {reward}', { reward: w.title }));
    } catch (e) {
      if ((e as ApiError).status === 409) {
        const have = Math.max(0, st?.points[m.id] ?? 0);
        const ok = await confirmDialog({
          title: t('No tiene estrellas suficientes'),
          body: t('{name} tiene {have} ⭐ y el premio cuesta {cost} ⭐. ¿Canjearlo igualmente?', { name: m.name, have, cost: w.cost }),
          confirm: t('Canjear igualmente'),
        });
        if (ok) await run(api.familyRedeem({ rewardId: rid, memberId: m.id, force: true }), t('Canjeado: {reward}', { reward: w.title }));
      } else toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card id="fam-stars" scope="global" title={t('Estrellas de cada niño')} icon="star" desc={t('Los cambios de aquí se aplican al momento, sin guardar.')}>
      {err && !st ? (
        <Callout kind="error">{err}</Callout>
      ) : !st ? (
        <div class="skeleton skeleton--card" />
      ) : kids.length === 0 ? (
        <p class="muted small">{t('Aquí verás las estrellas de los niños cuando los añadas y guardes.')}</p>
      ) : (
        <ul class="fam-balances">
          {kids.map((m) => (
            <li class="fam-balance" key={m.id}>
              <Avatar m={m} size={36} />
              <div class="fam-balance__who">
                <strong>{m.name}</strong>
                <span class="fam-stars">⭐ {Math.max(0, st.points[m.id] ?? 0)}</span>
                <GoalLine m={m} rewards={rewards} points={st.points[m.id] ?? 0} />
              </div>
              <div class="fam-balance__actions">
                <Button size="sm" loading={busy === `p-${m.id}`} onClick={() => act(`p-${m.id}`, () => api.familyAdjust({ memberId: m.id, delta: 1 }))}>
                  +1
                </Button>
                <Button size="sm" loading={busy === `m-${m.id}`} onClick={() => act(`m-${m.id}`, () => api.familyAdjust({ memberId: m.id, delta: -1 }))}>
                  −1
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setAdjust(m)}>
                  {t('Ajustar…')}
                </Button>
                <Button size="sm" variant="primary" icon="star" loading={busy === `r-${m.id}`} onClick={() => void redeem(m)}>
                  {t('Canjear')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {adjust && <AdjustDialog member={adjust} onClose={() => setAdjust(null)} onDone={(s) => fam.setSt(s)} />}
    </Card>
  );
}

function AdjustDialog({ member, onClose, onDone }: { member: FamilyMember; onClose: () => void; onDone: (s: FamilyAdminState) => void }) {
  const [delta, setDelta] = useState(5);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(delta) && delta !== 0 && Math.abs(delta) <= 500;
  const submit = async (e?: Event) => {
    e?.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const r = await api.familyAdjust({ memberId: member.id, delta, note: note.trim() || undefined });
      onDone(r.state);
      toast(t('Estrellas ajustadas'));
      onClose();
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('Ajustar las estrellas de {name}', { name: member.name })}
      icon="star"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" loading={busy} disabled={!valid} onClick={() => void submit()}>
            {t('Guardar')}
          </Button>
        </>
      }
    >
      <form class="fam-adjust" onSubmit={submit}>
        <Field label={t('Estrellas')} hint={t('En negativo para quitar, por ejemplo -3.')}>
          <NumberInput value={delta} min={-500} max={500} suffix="⭐" error={!valid} onValue={setDelta} />
        </Field>
        <Field label={t('Motivo (opcional)')}>
          <TextInput value={note} onValue={setNote} maxLength={80} placeholder={t('Ej.: Ayudó a recoger la cocina')} />
        </Field>
      </form>
    </Modal>
  );
}

/** The reward a kid saves for (#53), under their stars: what it is and how many stars are still missing. */
function GoalLine({ m, rewards, points }: { m: FamilyMember; rewards: StoredConfig['family']['rewards']; points: number }) {
  const w = m.goal ? rewards.find((x) => x.id === m.goal) : undefined;
  if (!w) return null;
  const missing = Math.max(0, w.cost - Math.max(0, points));
  return (
    <span class="muted small fam-goal">
      🎯 {t('Ahorra para {reward}', { reward: `${w.emoji} ${w.title}` })} · {missing ? t('{n} ⭐ para conseguirlo', { n: missing }) : t('Ya tiene bastantes')}
    </span>
  );
}

/** " · asked from Lucía's phone, approved in the admin" of a redemption that was asked for (#53). */
function askedText(r: FamilyAdminState['redemptions'][number]): string {
  if (!r.asked) return '';
  const asked = r.asked.via === 'member' && r.asked.name ? t('pedido desde el móvil de {name}', { name: r.asked.name }) : t('pedido desde la página familiar');
  return ` · ${asked}, ${r.by === 'phone' ? t('aprobado en la página familiar') : t('aprobado en el panel')}`;
}

/** Rewards a kid asked for from a phone (#53): approve (the stars come off) or decline (nothing changes). */
function RequestsCard({ saved, fam }: { saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, run } = fam;
  const [busy, setBusy] = useState('');
  const list = st?.requests ?? [];
  if (!list.length) return null;
  const members = new Map((saved.family?.members ?? []).map((m) => [m.id, m]));
  const rewards = new Map((saved.family?.rewards ?? []).map((w) => [w.id, w]));
  const answer = async (id: string, approve: boolean, title: string) => {
    setBusy(`${id}-${approve ? 'y' : 'n'}`);
    await run(api.familyAnswer(id, approve), approve ? t('Aprobado: {reward}', { reward: title }) : t('Rechazado: {reward}', { reward: title }));
    setBusy('');
  };
  return (
    <Card id="fam-requests" scope="global" title={t('Premios pedidos')} icon="star" desc={t('Al aprobar se quitan las estrellas; al rechazar no cambia nada. Se borran solos a los 7 días.')}>
      <ul class="fam-balances">
        {list.map((q) => {
          const m = members.get(q.memberId);
          const w = rewards.get(q.rewardId);
          if (!m || !w) return null;
          const have = Math.max(0, st?.points[m.id] ?? 0);
          return (
            <li class="fam-balance" key={q.id}>
              <Avatar m={m} size={36} />
              <div class="fam-balance__who">
                <strong>
                  {m.name}: {w.emoji} {w.title}
                </strong>
                <span class="muted small">
                  {w.cost} ⭐ · {t('tiene {n} ⭐', { n: have })} · {relTime(q.at)}
                </span>
              </div>
              <div class="fam-balance__actions">
                <Button size="sm" variant="ghost" loading={busy === `${q.id}-n`} disabled={!!busy} onClick={() => void answer(q.id, false, w.title)}>
                  {t('Rechazar')}
                </Button>
                <Button size="sm" variant="primary" icon="check" loading={busy === `${q.id}-y`} disabled={!!busy || have < w.cost} onClick={() => void answer(q.id, true, w.title)}>
                  {t('Aprobar')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Last routines, redemptions and adjustments, newest first, with undo on the last two. */
function HistoryCard({ saved, fam }: { saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, run } = fam;
  const [busy, setBusy] = useState('');
  const members = new Map((saved.family?.members ?? []).map((m) => [m.id, m]));
  const rows = useMemo(() => {
    if (!st) return [];
    type Row = { key: string; at: string; memberId: string; text: string; delta: number | null; undo?: { kind: 'redemption' | 'adjustment'; id: string } };
    const out: Row[] = [];
    for (const c of st.completions)
      out.push({ key: `c-${c.date}-${c.choreId}`, at: c.at, memberId: c.memberId, text: `${c.emoji} ${c.title}`, delta: members.get(c.memberId)?.kid && c.points ? c.points : null });
    for (const r of st.redemptions)
      out.push({ key: `r-${r.id}`, at: r.at, memberId: r.memberId, text: `${t('Premio')}: ${r.emoji} ${r.title}${askedText(r)}`, delta: -r.cost, undo: { kind: 'redemption', id: r.id } });
    for (const a of st.adjustments)
      out.push({ key: `a-${a.id}`, at: a.at, memberId: a.memberId, text: a.note ? `${t('Ajuste')}: ${a.note}` : t('Ajuste a mano'), delta: a.delta, undo: { kind: 'adjustment', id: a.id } });
    return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 40);
  }, [st, saved]);
  if (!st) return null;
  return (
    <Card id="fam-history" scope="global" title={t('Historial')} icon="history" desc={t('Rutinas de los últimos 14 días, premios canjeados y ajustes.')}>
      {rows.length === 0 ? (
        <p class="muted small">{t('Todavía no hay nada.')}</p>
      ) : (
        <ul class="fam-history">
          {rows.map((r) => {
            const m = members.get(r.memberId);
            return (
              <li key={r.key}>
                {m ? <Avatar m={m} size={24} /> : <span class="fam-avatar" style={{ width: '24px', height: '24px' }} />}
                <span class="fam-history__text">
                  <strong>{m?.name ?? t('Persona borrada')}</strong> {r.text}
                </span>
                {r.delta != null && <span class={`fam-history__delta ${r.delta < 0 ? 'is-neg' : ''}`}>{`${r.delta > 0 ? '+' : ''}${r.delta} ⭐`}</span>}
                <span class="muted small fam-history__when" title={fmtDateTime(r.at)}>
                  {relTime(r.at)}
                </span>
                {r.undo ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === r.key}
                    onClick={async () => {
                      setBusy(r.key);
                      await run(api.familyUndo(r.undo!.kind, r.undo!.id), t('Deshecho'));
                      setBusy('');
                    }}
                  >
                    {t('Deshacer')}
                  </Button>
                ) : (
                  <span class="fam-history__undo-space" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ Acceso */

function AccessTab(props: SectionProps & { fam: FamilyStateApi }) {
  const { full, setFull, saved, fam } = props;
  return (
    <div id="fam-access" class="fam-stack">
      {has('familyAccess') && <FamilyAccessCard saved={saved} />}
      <FamilyLinkCard saved={saved} fam={fam} />
      <Card id="fam-screen" scope="screen" title={t('En esta pantalla')} icon="monitor" desc={t('Quién sale, el código QR y si se puede marcar tocando la pantalla.')}>
        <FamilyScreenOptions cfg={props.cfg} set={props.set} />
        <TouchHelp />
      </Card>
      <Card id="fam-privacy" scope="global" title={t('En modo privado')} icon="lock" desc={t('Cuando una pantalla está en modo privado (por ejemplo con invitados).')}>
        <Segmented
          full
          value={full.family.privacy}
          options={[
            { value: 'initials', label: t('Mostrar solo iniciales') },
            { value: 'hide', label: t('Ocultar las rutinas') },
          ]}
          onChange={(v) => setFull((d) => void (d.family.privacy = v))}
        />
        <p class="muted small">
          {full.family.privacy === 'hide'
            ? t('Las rutinas no se ven. El menú de comidas sigue a la vista.')
            : t('Se ven las rutinas con la inicial de cada niño, sin estrellas, sin QR y sin poder marcar tocando.')}
        </p>
      </Card>
    </div>
  );
}

function FamilyLinkCard({ saved, fam }: { saved: StoredConfig; fam: FamilyStateApi }) {
  const { st, err, setSt } = fam;
  const [busy, setBusy] = useState('');
  const link = st?.link;
  const origin = shareOrigin(st);
  const url = link?.path ? `${origin || serverOrigin()}${link.path}` : '';
  const create = async (again: boolean) => {
    if (again) {
      const ok = await confirmDialog({
        title: t('¿Crear un enlace nuevo?'),
        body: t('El enlace actual deja de funcionar al momento. Después abre el nuevo en cada móvil o escanea otra vez el QR.'),
        confirm: t('Crear enlace nuevo'),
        danger: true,
      });
      if (!ok) return;
    }
    setBusy('create');
    try {
      const r = await api.familyLink();
      if (st) setSt({ ...st, link: r.link });
      toast(again ? t('Enlace nuevo creado. El anterior ya no funciona.') : t('Enlace familiar creado'));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };
  const revoke = async () => {
    const ok = await confirmDialog({
      title: t('¿Quitar el enlace familiar?'),
      body: t('Los móviles que lo usan dejan de ver las rutinas y el QR desaparece de las pantallas.'),
      confirm: t('Quitar enlace'),
      danger: true,
    });
    if (!ok) return;
    setBusy('revoke');
    try {
      await api.revokeFamilyLink();
      if (st) setSt({ ...st, link: { exists: false, path: null, createdAt: null } });
      toast(t('Enlace quitado'));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card
      scope="global"
      title={t('Enlace familiar')}
      icon="link"
      desc={t('Un enlace para los móviles de casa. Con él se ven las rutinas de hoy, se marcan y se ven las estrellas. No da acceso al panel, ni a los calendarios ni a las fotos.')}
    >
      {!saved.family?.enabled && <Callout kind="warn">{t('Activa la familia y guarda para que el enlace funcione.')}</Callout>}
      {err && !st ? (
        <Callout kind="error">{err}</Callout>
      ) : !st ? (
        <div class="skeleton skeleton--card" />
      ) : !link?.exists ? (
        <div class="fam-link-empty">
          <p class="muted small">{t('Todavía no hay enlace. Al crearlo, las pantallas con un diseño para niños muestran su código QR.')}</p>
          <Button variant="primary" icon="link" loading={busy === 'create'} onClick={() => void create(false)}>
            {t('Crear enlace familiar')}
          </Button>
        </div>
      ) : (
        <div class="plink">
          {origin && (
            <div class="plink__qr">
              <Qr text={url} label={t('Código QR del enlace familiar')} />
              <span class="muted small">{t('Escanéalo con el móvil')}</span>
            </div>
          )}
          <div class="plink__main">
            <Field label={t('Enlace familiar')}>
              <CopyField value={url} />
            </Field>
            {isLocalhost() && origin && <p class="muted small">{t('Estás en «localhost»: el enlace usa la dirección de red de este ordenador ({host}) para que funcione en otros dispositivos.', { host: new URL(origin).host })}</p>}
            {isLocalhost() && !origin && (
              <Callout kind="warn">{t('Estás en «localhost» y no se conoce la dirección de red de este servidor: abre el panel con su IP o su nombre (o define LAN_ADDRESS) para obtener el QR.')}</Callout>
            )}
            <div class="plink__actions">
              <a class="btn btn--default btn--sm" href={link.path!} target="_blank" rel="noopener noreferrer">
                <Icon name="external" size={15} />
                <span>{t('Abrir')}</span>
              </a>
              <Button size="sm" variant="ghost" icon="refresh" loading={busy === 'create'} onClick={() => void create(true)}>
                {t('Crear un enlace nuevo')}
              </Button>
              <Button size="sm" variant="ghost" icon="trash" loading={busy === 'revoke'} onClick={() => void revoke()}>
                {t('Quitar enlace')}
              </Button>
              {link.createdAt && <span class="muted small">{t('Creado {when}', { when: relTime(link.createdAt) })}</span>}
            </div>
            <p class="muted small">{t('Cualquiera con el enlace puede marcar rutinas: compártelo solo con la familia. Si se pierde un móvil, crea un enlace nuevo.')}</p>
          </div>
        </div>
      )}
    </Card>
  );
}

/** How touching the screen works (Acceso tab). */
function TouchHelp() {
  return (
    <div class="fam-help">
      <strong class="small">{t('Cómo funciona marcar tocando la pantalla')}</strong>
      <ul class="small muted">
        <li>{t('Sirve para tablets y monitores táctiles con los diseños Rutinas y Familia, del estilo Niños.')}</li>
        <li>{t('Cada niño toca su rutina para marcarla. Si se equivoca, la toca otra vez y se desmarca.')}</li>
        <li>{t('Los premios no se canjean en la pantalla, solo en el móvil (si lo permites) o aquí.')}</li>
        <li>{t('Mientras la pantalla está en modo privado no se puede marcar.')}</li>
        <li>{t('En modo abierto vale cualquier pantalla de tu red. En modo privado, la pantalla necesita su enlace privado o estar vinculada.')}</li>
      </ul>
    </div>
  );
}

/**
 * Per-screen family options (this screen): touch, QR and who appears. Used in Familia › Acceso and under the kids
 * layouts in Diseño.
 */
export function FamilyScreenOptions({ cfg, set, compact }: { cfg: AppConfig; set: SectionProps['set']; compact?: boolean }) {
  const f = cfg.family;
  const ids = f.memberIds;
  const pick = Array.isArray(ids);
  const toggle = (id: string, on: boolean) =>
    set((d) => {
      const cur = d.family.memberIds ?? [];
      const next = new Set(on ? [...cur, id] : cur.filter((x) => x !== id));
      d.family.memberIds = d.family.members.map((m) => m.id).filter((x) => next.has(x));
    });
  return (
    <>
      <ToggleRow
        label={t('Permitir marcar tocando esta pantalla')}
        hint={t(cfg.screen.touch === true ? 'Activado con «Pantalla táctil» en los ajustes de la pantalla.' : 'Necesita una pantalla táctil. No funciona mientras la pantalla está en modo privado.')}
        checked={f.touch || cfg.screen.touch === true}
        disabled={cfg.screen.touch === true}
        onChange={(v) => set((d) => void (d.family.touch = v))}
      />
      <ToggleRow
        label={t('Mostrar el código QR en la pantalla')}
        hint={t('Para abrir el enlace familiar con el móvil. Solo sale si has creado el enlace.')}
        checked={f.showQr}
        onChange={(v) => set((d) => void (d.family.showQr = v))}
      />
      {f.chores.some((h) => h.kind === 'grabs') && (
        <ToggleRow
          label={t('Mostrar las tareas para quien quiera')}
          hint={t('Las opcionales que cualquiera puede hacer. Apagado, esta pantalla no las muestra.')}
          checked={f.grabs !== false}
          onChange={(v) =>
            set((d) => {
              if (v) delete d.family.grabs;
              else d.family.grabs = false;
            })
          }
        />
      )}
      {!compact && f.members.length > 0 && (
        <Field label={t('Quién sale en esta pantalla')}>
          <Segmented
            full
            value={pick ? 'pick' : 'all'}
            options={[
              { value: 'all', label: t('Todos') },
              { value: 'pick', label: t('Elegir') },
            ]}
            onChange={(v) => set((d) => void (d.family.memberIds = v === 'all' ? null : d.family.members.map((m) => m.id)))}
          />
          {pick && (
            <ul class="gcal-list screen-src-list fam-who">
              {f.members.map((m) => {
                const on = ids!.includes(m.id);
                return (
                  <li key={m.id}>
                    <label class={`gcal ${on ? 'is-on' : ''}`}>
                      <input type="checkbox" checked={on} onChange={(e) => toggle(m.id, e.currentTarget.checked)} />
                      <span class="check-box">
                        <Icon name="check" size={12} />
                      </span>
                      <Avatar m={m} size={22} />
                      <span class="gcal__name">{m.name || t('Sin nombre')}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {pick && ids!.length === 0 && <Callout kind="warn">{t('No has elegido a nadie: esta pantalla no mostrará rutinas.')}</Callout>}
        </Field>
      )}
    </>
  );
}

/**
 * Routines and chores still with the ⭐ they started with whose name suggests an emoji (#53): one button gives each
 * its own, so the wall shows 🪥 or 🛏️ and not a column of stars. Saved with the rest.
 */
function StarEmojis({ chores, setFull }: { chores: FamilyChore[]; setFull: (fn: (d: StoredConfig) => void) => void }) {
  const n = chores.filter((h) => h.emoji === '⭐' && guessEmoji(h.title)).length;
  if (!n) return null;
  return (
    <div class="fam-empty-row">
      <span class="muted small">{n === 1 ? t('Una rutina o tarea tiene la ⭐ de siempre.') : t('{n} rutinas o tareas tienen la ⭐ de siempre.', { n })}</span>
      <Button size="sm" variant="ghost" icon="wand" onClick={() => setFull((d) => {
        for (const h of d.family.chores) if (h.emoji === '⭐') h.emoji = guessEmoji(h.title) ?? '⭐';
      })}>
        {t('Poner un emoji según el nombre')}
      </Button>
    </div>
  );
}
