// The cards that can be added to the Home page (#58): shortcuts to admin pages, redeeming a reward, giving or taking
// stars, a quick to-do and the rewards kids asked for. Family actions go to the family endpoints at once (nothing to
// save); a to-do is saved at once with `commit`, without saving the rest of the draft.
import { useState } from 'preact/hooks';
import type { FamilyAdminState, FamilyMember, StoredConfig } from '../../shared/types';
import { LOCAL_LIST } from '../../../server/core/listsCore.js';
import { api, ApiError } from '../api';
import { caps } from '../caps';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Modal, NumberInput, Segmented, Select, TextInput } from '../components/ui';
import { relTime, t } from '../i18n';
import { accountNav, filterNav, NAV_ITEMS, type NavMeta } from '../navFilter';
import { lists, listsErrorText, useAdminLists } from '../lists';
import { uid } from '../util';
import type { SectionProps } from './common';
import { MAX_HOME_SHORTCUTS } from '../../../server/core/homeCore.js';
import { Avatar, errorText } from './Family';
import { MoneyRequestRows } from './FamilyMoney';

/** Family state shared by the family cards of the page (loaded once for all of them). */
export interface HomeFamily {
  st: FamilyAdminState | null;
  err: string;
  setSt: (s: FamilyAdminState) => void;
}

const kidsOf = (saved: StoredConfig) => (saved.family?.members ?? []).filter((m) => m.kid);
const starsOf = (fam: HomeFamily, id: string) => Math.max(0, fam.st?.points[id] ?? 0);
/** The family state could not be loaded: say so instead of a form that cannot be used. */
const famFailed = (fam: HomeFamily) => !fam.st && !!fam.err;
const FamError = ({ fam }: { fam: HomeFamily }) => <Callout kind="error">{fam.err}</Callout>;

/** Pages a shortcut may open: the admin's own nav, as the server offers it, without Home itself. */
export function shortcutPages(): NavMeta[] {
  const c = caps();
  return accountNav(filterNav(NAV_ITEMS, c), c).filter((n) => n.id !== 'home');
}

/** Big buttons to the admin pages picked for it. */
export function ShortcutsCard({ sections, go, onPick }: { sections: string[]; go: (r: string) => void; onPick: () => void }) {
  const pages = shortcutPages();
  const list = sections.map((id) => pages.find((p) => p.id === id)).filter((p): p is NavMeta => !!p);
  return (
    <Card
      title={t('Accesos directos')}
      icon="zap"
      actions={
        <Button size="sm" variant="ghost" onClick={onPick}>
          {t('Elegir páginas')}
        </Button>
      }
    >
      {list.length === 0 ? (
        <p class="muted small">{t('Elige las páginas que más usas y tendrás un botón para cada una aquí.')}</p>
      ) : (
        <div class="home-shortcuts">
          {list.map((p) => (
            <button type="button" class="home-shortcut" onClick={() => go(p.id)}>
              <Icon name={p.icon} size={22} />
              <span>{t(p.label)}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Which pages the Shortcuts card shows, in the nav's order. */
export function ShortcutsDialog({ sections, onClose, onSave }: { sections: string[]; onClose: () => void; onSave: (s: string[]) => void | Promise<void> }) {
  const pages = shortcutPages();
  const [pick, setPick] = useState<string[]>(sections.filter((s) => pages.some((p) => p.id === s)));
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) => setPick((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX_HOME_SHORTCUTS ? cur : [...cur, id]));
  const ordered = pages.filter((p) => pick.includes(p.id)).map((p) => p.id);
  return (
    <Modal
      title={t('Accesos directos')}
      icon="zap"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSave(ordered);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('Guardar')}
          </Button>
        </>
      }
    >
      <p class="muted small">{t('Hasta {n} páginas.', { n: MAX_HOME_SHORTCUTS })}</p>
      <div class="home-pick">
        {pages.map((p) => {
          const on = pick.includes(p.id);
          return (
            <label class={`gcal ${on ? 'is-on' : ''}`}>
              <input type="checkbox" checked={on} disabled={!on && pick.length >= MAX_HOME_SHORTCUTS} onChange={() => toggle(p.id)} />
              <span class="check-box">
                <Icon name="check" size={12} />
              </span>
              <Icon name={p.icon} size={16} />
              <span class="gcal__name">{t(p.label)}</span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}

/** One button per kid, with their stars. */
function KidPicker({ kids, value, onChange, fam }: { kids: FamilyMember[]; value: string; onChange: (id: string) => void; fam: HomeFamily }) {
  return (
    <div class="home-kids" role="radiogroup" aria-label={t('Niño')}>
      {kids.map((m) => (
        <button type="button" role="radio" aria-checked={m.id === value} class={`home-kid ${m.id === value ? 'is-on' : ''}`} onClick={() => onChange(m.id)}>
          <Avatar m={m} size={30} />
          <span class="home-kid__name">{m.name}</span>
          <span class="fam-stars small">⭐ {starsOf(fam, m.id)}</span>
        </button>
      ))}
    </div>
  );
}

function NoKids({ go }: { go: (r: string) => void }) {
  return (
    <p class="muted small">
      {t('Aquí verás las estrellas de los niños cuando los añadas y guardes.')}{' '}
      <button type="button" class="link-btn" onClick={() => go('family')}>
        {t('Ir a Familia')}
      </button>
    </p>
  );
}

/** Pick a kid and a reward, confirm, and the stars come off. */
export function RedeemCard({ saved, fam, go }: { saved: StoredConfig; fam: HomeFamily; go: (r: string) => void }) {
  const kids = kidsOf(saved);
  const rewards = saved.family?.rewards ?? [];
  const [kid, setKid] = useState('');
  const [rid, setRid] = useState('');
  const [busy, setBusy] = useState(false);
  const m = kids.find((k) => k.id === kid) ?? kids[0];
  const w = rewards.find((x) => x.id === rid) ?? (m?.goal ? rewards.find((x) => x.id === m.goal) : undefined) ?? rewards[0];
  const redeem = async () => {
    if (!m || !w) return;
    const have = starsOf(fam, m.id);
    const ok = await confirmDialog({
      title: t('¿Canjear {reward} para {name}?', { reward: `${w.emoji} ${w.title}`, name: m.name }),
      body: have >= w.cost ? t('Se quitan {cost} ⭐ y le quedan {left} ⭐.', { cost: w.cost, left: have - w.cost }) : t('{name} tiene {have} ⭐ y el premio cuesta {cost} ⭐. ¿Canjearlo igualmente?', { name: m.name, have, cost: w.cost }),
      confirm: have >= w.cost ? t('Canjear') : t('Canjear igualmente'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api.familyRedeem({ rewardId: w.id, memberId: m.id, force: have < w.cost || undefined });
      fam.setSt(r.state);
      toast(t('Canjeado: {reward}', { reward: w.title }));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Canjear un premio')} icon="star">
      {!kids.length ? (
        <NoKids go={go} />
      ) : famFailed(fam) ? (
        <FamError fam={fam} />
      ) : !rewards.length ? (
        <p class="muted small">{t('Añade premios y guarda primero.')}</p>
      ) : (
        <div class="home-form">
          <KidPicker kids={kids} value={m.id} onChange={setKid} fam={fam} />
          <Select value={w.id} options={rewards.map((x) => ({ value: x.id, label: `${x.emoji} ${x.title} · ${x.cost} ⭐` }))} onChange={setRid} />
          <Button variant="primary" icon="star" loading={busy} disabled={!fam.st} onClick={() => void redeem()}>
            {t('Canjear')}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Give or take stars: a kid, how many and why. */
export function StarsQuickCard({ saved, fam, go }: { saved: StoredConfig; fam: HomeFamily; go: (r: string) => void }) {
  const kids = kidsOf(saved);
  const [kid, setKid] = useState('');
  const [sign, setSign] = useState<'give' | 'take'>('give');
  const [n, setN] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const m = kids.find((k) => k.id === kid) ?? kids[0];
  const valid = Number.isInteger(n) && n >= 1 && n <= 500;
  const submit = async (e?: Event) => {
    e?.preventDefault();
    if (!m || !valid) return;
    setBusy(true);
    try {
      const r = await api.familyAdjust({ memberId: m.id, delta: sign === 'give' ? n : -n, note: note.trim() || undefined });
      fam.setSt(r.state);
      toast(sign === 'give' ? t('{name}: +{n} ⭐', { name: m.name, n }) : t('{name}: −{n} ⭐', { name: m.name, n }));
      setNote('');
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Dar o quitar estrellas')} icon="star">
      {!kids.length ? (
        <NoKids go={go} />
      ) : famFailed(fam) ? (
        <FamError fam={fam} />
      ) : (
        <form class="home-form" onSubmit={submit}>
          <KidPicker kids={kids} value={m.id} onChange={setKid} fam={fam} />
          <div class="home-form__row">
            <Segmented
              size="sm"
              value={sign}
              onChange={setSign}
              options={[
                { value: 'give', label: t('Dar') },
                { value: 'take', label: t('Restar') },
              ]}
            />
            <div class="home-form__num">
              <NumberInput value={n} min={1} max={500} suffix="⭐" error={!valid} onValue={setN} />
            </div>
          </div>
          <TextInput value={note} onValue={setNote} maxLength={80} placeholder={t('Motivo (opcional)')} aria-label={t('Motivo (opcional)')} />
          <Button type="submit" variant="primary" loading={busy} disabled={!valid || !fam.st}>
            {sign === 'give' ? t('Dar {n} ⭐ a {name}', { n: valid ? n : '?', name: m.name }) : t('Quitar {n} ⭐ a {name}', { n: valid ? n : '?', name: m.name })}
          </Button>
        </form>
      )}
    </Card>
  );
}

/** Rewards kids asked for from a phone (#53): approve (the stars come off) or decline. */
export function RequestsQuickCard({ saved, fam, go }: { saved: StoredConfig; fam: HomeFamily; go: (r: string) => void }) {
  const [busy, setBusy] = useState('');
  const members = new Map((saved.family?.members ?? []).map((m) => [m.id, m]));
  const rewards = new Map((saved.family?.rewards ?? []).map((w) => [w.id, w]));
  const list = (fam.st?.requests ?? []).filter((q) => members.has(q.memberId) && rewards.has(q.rewardId));
  // stars a kid wants to turn into money (#82) wait here too
  const money = Boolean(fam.st?.money?.requests.length);
  const answer = async (id: string, approve: boolean, title: string) => {
    setBusy(`${id}-${approve ? 'y' : 'n'}`);
    try {
      const r = await api.familyAnswer(id, approve);
      fam.setSt(r.state);
      toast(approve ? t('Aprobado: {reward}', { reward: title }) : t('Rechazado: {reward}', { reward: title }));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };
  return (
    <Card
      title={t('Premios pedidos')}
      icon="star"
      actions={
        <Button size="sm" variant="ghost" onClick={() => go('family')}>
          {t('Ver todo')}
        </Button>
      }
    >
      {famFailed(fam) ? (
        <FamError fam={fam} />
      ) : !fam.st ? (
        <div class="skeleton" />
      ) : list.length === 0 ? (
        !money && <p class="muted small">{t('Nadie ha pedido ningún premio.')}</p>
      ) : (
        <ul class="fam-balances">
          {list.map((q) => {
            const m = members.get(q.memberId)!;
            const w = rewards.get(q.rewardId)!;
            const have = starsOf(fam, m.id);
            return (
              <li class="fam-balance" key={q.id}>
                <Avatar m={m} size={32} />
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
      )}
      {money && <MoneyRequestRows saved={saved} fam={fam} />}
    </Card>
  );
}

const TODO_SHOWN = 6;
/** Max to-dos the config keeps (server/core/validate.js todo.items). */
const TODO_MAX = 100;

/** Marco's own to-do list: add a task, tick the open ones. Saved at once. */
export function TodoQuickCard({ saved, commit, syncLists, go }: Pick<SectionProps, 'saved' | 'commit' | 'syncLists' | 'go'>) {
  // a server with own lists: the change goes to the list alone, not with the config
  const own = useAdminLists(syncLists);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const items = own?.lists.find((l) => l.id === LOCAL_LIST)?.items ?? saved.todo.items.filter((i) => !i.board);
  const open = items.filter((i) => !i.done);
  const fail = (e: unknown) => {
    const ae = e as ApiError;
    toast(`${t('No se pudo guardar')}: ${ae.message === 'network' ? t('servidor no disponible') : ae.message}`, 'error');
  };
  const add = async (e: Event) => {
    e.preventDefault();
    const v = text.trim().slice(0, 200);
    if (!v) return;
    if (own) {
      const r = lists.push({ op: 'add', list: LOCAL_LIST, text: v });
      if (r.error) return toast(listsErrorText({ code: r.error }), 'error');
      setText('');
      return toast(t('Tarea añadida'));
    }
    if (items.length >= TODO_MAX) return toast(t('La lista está llena: borra las completadas.'), 'error');
    setBusy('add');
    try {
      // the id is made once: commit runs the change more than once (saved config, retries, the draft)
      const id = uid('t');
      await commit((d) => void d.todo.items.push({ id, text: v, done: false }));
      setText('');
      toast(t('Tarea añadida'));
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  };
  const tick = async (id: string) => {
    if (own) return void lists.push({ op: 'done', item: id, done: true });
    setBusy(id);
    try {
      await commit((d) => {
        const it = d.todo.items.find((x) => x.id === id);
        if (it) it.done = true;
      });
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  };
  return (
    <Card
      title={t('Añadir una tarea')}
      icon="checklist"
      actions={
        <Button size="sm" variant="ghost" onClick={() => go('todo')}>
          {t('Ver todo')}
        </Button>
      }
    >
      <form class="search-row" onSubmit={add}>
        <TextInput value={text} onValue={setText} maxLength={200} placeholder={t('Nueva tarea…')} aria-label={t('Nueva tarea…')} />
        <Button type="submit" variant="primary" icon="plus" loading={busy === 'add'} disabled={!text.trim()}>
          {t('Añadir')}
        </Button>
      </form>
      {open.length > 0 && (
        <ul class="todo-list home-todo">
          {open.slice(0, TODO_SHOWN).map((it) => (
            <li key={it.id}>
              <label class="todo-check">
                <input type="checkbox" checked={false} disabled={!!busy} onChange={() => void tick(it.id)} aria-label={t('Hecha')} />
                <span class="check-box">
                  <Icon name="check" size={12} />
                </span>
              </label>
              <span class="home-todo__text">{it.text}</span>
            </li>
          ))}
        </ul>
      )}
      {open.length > TODO_SHOWN && <p class="muted small">{t('{n} más', { n: open.length - TODO_SHOWN })}</p>}
    </Card>
  );
}
