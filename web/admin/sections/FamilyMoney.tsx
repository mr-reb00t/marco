// Familia > Paga (#82): pocket money, a balance per kid next to the stars (server/core/moneyCore.js). The currency, the
// allowances and the rate are config (saved with the save bar); the balances, the requests and the history are live state
// and change at once, like the stars.
import { useEffect, useState } from 'preact/hooks';
import { MAX_AMOUNT, MAX_MONEY_NOTE, MAX_RATE_STARS, worthOf } from '../../../server/core/moneyCore.js';
import type { FamilyAdminState, FamilyMember, FamilyMoneyConfig, FamilyMoneyEntry, StoredConfig } from '../../shared/types';
import { amountOk, amountText, moneyDecimals, moneySteps, moneyText, parseAmount } from '../../shared/money';
import { api, type ApiError } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Button, Callout, Card, Empty, Field, Modal, NumberInput, Segmented, Select, TextInput, ToggleRow } from '../components/ui';
import { CURRENCIES, householdCurrency } from '../currencies';
import { fmtDateTime, fmtDay, weekdayNames } from '../dates';
import { getLang, locale, relTime, t } from '../i18n';
import type { SectionProps } from './common';
import { Avatar, errorText, type FamilyStateApi } from './Family';

/** An amount in words, and the text under one that cannot be saved. */
const say = (amount: number, currency: string, signed = false) => moneyText(amount, currency, locale(), signed);
const amountError = (currency: string) => t('Escribe una cantidad entre {min} y {max}.', { min: say(moneyDecimals(currency) ? 1 : 100, currency), max: say(MAX_AMOUNT, currency) });

/** An amount typed with a comma or a point; NaN while it is not one. */
function AmountInput({ value, currency, onValue, error }: { value: number; currency: string; onValue: (v: number) => void; error?: boolean }) {
  const [text, setText] = useState(() => amountText(value, locale()));
  useEffect(() => {
    if (!Object.is(parseAmount(text), value)) setText(amountText(value, locale()));
  }, [value]);
  const parts = new Intl.NumberFormat(locale(), { style: 'currency', currency }).formatToParts(1);
  const sign = parts.find((p) => p.type === 'currency')?.value ?? currency;
  return (
    <TextInput
      class="fam-money__amount"
      inputMode="decimal"
      autocomplete="off"
      value={text}
      error={error}
      aria-label={t('Cantidad')}
      {...(parts[0].type === 'currency' ? { prefix: sign } : { suffix: sign })}
      onValue={(v) => {
        setText(v);
        onValue(parseAmount(v));
      }}
    />
  );
}

export function MoneyTab({ full, setFull, saved, errors, fam, go }: SectionProps & { fam: FamilyStateApi }) {
  const f = full.family;
  const m = f.money;
  const kids = f.members.filter((x) => x.kid);
  const upd = (fn: (x: FamilyMoneyConfig) => void) => setFull((d) => void (d.family.money && fn(d.family.money)));
  const turn = (on: boolean) =>
    setFull((d) => {
      if (on) {
        const lang = (d.screens.find((s) => s.id === d.defaultScreen) ?? d.screens[0])?.screen.language ?? getLang();
        d.family.money = { ...(d.family.money ?? { currency: householdCurrency(d.datetime?.timezone ?? '', lang), allowances: {} }), enabled: true };
      } else if (saved.family.money && d.family.money) d.family.money.enabled = false;
      // never saved: as if it had not been touched
      else delete d.family.money;
    });
  // on where it counts, the server: what is done every week comes first, the settings after it
  const live = !!saved.family.money?.enabled && saved.family.members.some((x) => x.kid);

  return (
    <div id="fam-money" class="fam-stack">
      {live && <MoneyRequests saved={saved} fam={fam} />}
      {live && <Balances saved={saved} fam={fam} />}
      <Card scope="global" title={t('Paga')} icon="coins" desc={t('Un saldo de dinero por niño, aparte de las estrellas. Es solo un cuaderno: Marco apunta, no mueve dinero de verdad.')}>
        <ToggleRow label={t('Llevar la cuenta de la paga')} hint={t('La paga se suma sola al saldo el día que toca. Cuando les das dinero, lo apuntas aquí.')} checked={!!m?.enabled} onChange={turn} />
        {m?.enabled && (
          <>
            <Field label={t('Moneda')} hint={t('Al cambiarla no se convierte nada: las cantidades se quedan igual, en la moneda nueva.')}>
              <Select value={m.currency} options={currencyOptions(m.currency)} onChange={(v) => upd((x) => void (x.currency = v))} />
            </Field>
            <ToggleRow
              label={t('Mostrar en la página familiar')}
              hint={t('Cuidado: cualquiera que tenga ese enlace ve el dinero de todos los niños. Cada niño ve siempre el suyo en su propia página.')}
              checked={m.onFamilyPage === true}
              onChange={(v) =>
                upd((x) => {
                  if (v) x.onFamilyPage = true;
                  else delete x.onFamilyPage;
                })
              }
            />
          </>
        )}
        {m?.enabled && !saved.family.money?.enabled && kids.length > 0 && <Callout>{t('Guarda los cambios para empezar a apuntar.')}</Callout>}
      </Card>
      {kids.length === 0 ? (
        <Card scope="global" title={t('Paga de cada niño')} icon="calendar">
          <Empty icon="users" title={t('Primero marca quién es niño o niña')}>
            <p>{t('La paga es de los niños. En Miembros, activa «Es un niño o niña» en quien vaya a tenerla.')}</p>
            <Button onClick={() => go('family/fam-members')}>{t('Ir a Miembros')}</Button>
          </Empty>
        </Card>
      ) : (
        m?.enabled && (
          <>
            <Allowances m={m} kids={kids} errors={errors} upd={upd} />
            <RateCard m={m} errors={errors} upd={upd} stars={f.showPoints} />
          </>
        )
      )}
      {live && <MoneyHistory saved={saved} fam={fam} />}
    </div>
  );
}

/** The usual currencies by name, and the one in use when it is another. */
function currencyOptions(current: string) {
  const names = new Intl.DisplayNames([locale()], { type: 'currency' });
  return [...new Set([...CURRENCIES, current])]
    .map((value) => {
      const n = names.of(value) ?? value;
      return { value, label: `${n.charAt(0).toLocaleUpperCase(locale())}${n.slice(1)} (${value})` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, locale()));
}

/* ---------------------------------------------------------------- saved with the save bar */

/** Monday first. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function Allowances({ m, kids, errors, upd }: { m: FamilyMoneyConfig; kids: FamilyMember[]; errors: SectionProps['errors']; upd: (fn: (x: FamilyMoneyConfig) => void) => void }) {
  const days = weekdayNames('long');
  return (
    <Card scope="global" title={t('Paga de cada niño')} icon="calendar" desc={t('Se suma al saldo ese día. La primera es la próxima vez que toque.')}>
      <ul class="fam-balances">
        {kids.map((k) => {
          const a = m.allowances[k.id];
          const bad = !!errors[`fam.mo.${k.id}.amount`];
          return (
            <li class="fam-balance fam-money__kid" key={k.id}>
              <Avatar m={k} size={32} />
              <strong class="fam-balance__who">{k.name || t('Sin nombre')}</strong>
              <Segmented
                size="sm"
                value={a?.every ?? 'none'}
                options={[
                  { value: 'none', label: t('Sin paga') },
                  { value: 'week', label: t('Cada semana') },
                  { value: 'month', label: t('Cada mes') },
                ]}
                onChange={(v) =>
                  upd((x) => {
                    if (v === 'none') delete x.allowances[k.id];
                    else x.allowances[k.id] = { amount: a?.amount ?? 500, every: v as 'week' | 'month', day: v === 'week' ? 6 : 1 };
                  })
                }
              />
              {a && (
                <div class="fam-money__when">
                  <AmountInput value={a.amount} currency={m.currency} error={bad} onValue={(v) => upd((x) => void (x.allowances[k.id].amount = v))} />
                  <Select
                    value={a.day}
                    options={a.every === 'week' ? WEEK.map((d) => ({ value: d, label: days[d] })) : Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: t('El día {day}', { day: i + 1 }) }))}
                    onChange={(v) => upd((x) => void (x.allowances[k.id].day = v))}
                  />
                  {bad && <span class="field__error">{amountError(m.currency)}</span>}
                  {a.every === 'month' && a.day > 28 && <span class="muted small">{t('En un mes más corto se suma el último día.')}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function RateCard({ m, errors, upd, stars }: { m: FamilyMoneyConfig; errors: SectionProps['errors']; upd: (fn: (x: FamilyMoneyConfig) => void) => void; stars: boolean }) {
  const r = m.rate;
  return (
    <Card scope="global" title={t('Estrellas por dinero')} icon="star">
      <ToggleRow
        label={t('Las estrellas se pueden cambiar por dinero')}
        hint={t('Las cambias tú aquí, o las pide el niño desde su página y tú lo apruebas.')}
        checked={!!r}
        onChange={(v) =>
          upd((x) => {
            if (v) x.rate = { stars: 10, amount: 100 };
            else delete x.rate;
          })
        }
      />
      {r && (
        <div class="fam-money__rate">
          <div class="fam-money__stars" title={t('Estrellas')}>
            <NumberInput value={r.stars} min={1} max={MAX_RATE_STARS} suffix="⭐" error={!!errors['fam.mo.rate.stars']} onValue={(v) => upd((x) => void (x.rate!.stars = v))} />
          </div>
          <span aria-hidden="true">=</span>
          <AmountInput value={r.amount} currency={m.currency} error={!!errors['fam.mo.rate.amount']} onValue={(v) => upd((x) => void (x.rate!.amount = v))} />
          {errors['fam.mo.rate.stars'] && <span class="field__error">{t(errors['fam.mo.rate.stars'])}</span>}
          {errors['fam.mo.rate.amount'] && <span class="field__error">{amountError(m.currency)}</span>}
        </div>
      )}
      {r && !stars && <Callout kind="warn">{t('Las estrellas están apagadas en Premios: mientras tanto no se pueden cambiar.')}</Callout>}
    </Card>
  );
}

/* ---------------------------------------------------------------- applied at once */

type Live = { saved: StoredConfig; fam: FamilyStateApi };

/** Kids who ask to turn stars into money: approve (the stars come off, the money goes in) or decline. */
function MoneyRequests({ saved, fam }: Live) {
  if (!fam.st?.money?.requests.length) return null;
  return (
    <Card id="fam-money-requests" scope="global" title={t('Piden cambiar estrellas')} icon="star" desc={t('Al aprobar se quitan las estrellas y se suma el dinero; al rechazar no cambia nada. Se borran solas a los 7 días.')}>
      <MoneyRequestRows saved={saved} fam={fam} />
    </Card>
  );
}

/** The requests themselves, here and on the Home card. */
export function MoneyRequestRows({ saved, fam }: { saved: StoredConfig; fam: { st: FamilyAdminState | null; setSt: (s: FamilyAdminState) => void } }) {
  const { st, setSt } = fam;
  const [busy, setBusy] = useState('');
  const list = st?.money?.requests ?? [];
  const cfg = saved.family.money;
  if (!st || !list.length || !cfg) return null;
  const { currency, rate } = cfg;
  const members = new Map(saved.family.members.map((x) => [x.id, x]));
  const answer = async (id: string, approve: boolean) => {
    setBusy(`${id}-${approve ? 'y' : 'n'}`);
    try {
      setSt((await api.familyMoneyAnswer(id, approve)).state);
      toast(approve ? t('Estrellas cambiadas por dinero') : t('Petición rechazada'));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };
  return (
    <ul class="fam-balances">
      {list.map((q) => {
        const m = members.get(q.memberId);
        if (!m) return null;
        const have = Math.max(0, st.points[m.id] ?? 0);
        const worth = worthOf(rate, q.stars);
        return (
          <li class="fam-balance" key={q.id}>
            <Avatar m={m} size={36} />
            <div class="fam-balance__who">
              <strong>
                {m.name}: {q.stars} ⭐{worth !== null && ` = ${say(worth, currency)}`}
              </strong>
              <span class="muted small">
                {t('tiene {n} ⭐', { n: have })} · {relTime(q.at)}
              </span>
              {worth === null && <span class="muted small">{t('El cambio ya no es el mismo: recházala y que lo pida otra vez.')}</span>}
            </div>
            <div class="fam-balance__actions">
              <Button size="sm" variant="ghost" loading={busy === `${q.id}-n`} disabled={!!busy} onClick={() => void answer(q.id, false)}>
                {t('Rechazar')}
              </Button>
              <Button size="sm" variant="primary" icon="check" loading={busy === `${q.id}-y`} disabled={!!busy || worth === null || have < q.stars} onClick={() => void answer(q.id, true)}>
                {t('Aprobar')}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Each saved kid's balance and next allowance, with what can be done to it. */
function Balances({ saved, fam }: Live) {
  const { st, err } = fam;
  const [open, setOpen] = useState<{ kind: 'pay' | 'add' | 'stars'; m: FamilyMember } | null>(null);
  const { currency, rate } = saved.family.money!;
  const kids = saved.family.members.filter((x) => x.kid);
  const money = st?.money;
  const dialog = open && st && money && { member: open.m, currency, onClose: () => setOpen(null), onDone: fam.setSt };
  return (
    <Card id="fam-money-balances" scope="global" title={t('Dinero de cada niño')} icon="coins" desc={t('Los cambios de aquí se aplican al momento, sin guardar.')}>
      {err && !st ? (
        <Callout kind="error">{err}</Callout>
      ) : !st || !money ? (
        <div class="skeleton skeleton--card" />
      ) : (
        <ul class="fam-balances fam-money__balances">
          {kids.map((m) => {
            const balance = money.balances[m.id] ?? 0;
            const next = money.next[m.id];
            const points = Math.max(0, st.points[m.id] ?? 0);
            return (
              <li class="fam-balance" key={m.id}>
                <Avatar m={m} size={36} />
                <div class="fam-balance__who">
                  <strong>{m.name}</strong>
                  <span class={`fam-money__balance ${balance < 0 ? 'is-neg' : ''}`}>{say(balance, currency)}</span>
                  {balance < 0 && <span class="muted small">{t('Tiene dinero adelantado')}</span>}
                  {next && <span class="muted small">{t('Próxima paga: {amount} · {date}', { amount: say(next.amount, currency), date: fmtDay(next.date, { year: false }) })}</span>}
                </div>
                <div class="fam-balance__actions">
                  <Button size="sm" variant="primary" icon="coins" onClick={() => setOpen({ kind: 'pay', m })}>
                    {t('Pagar')}
                  </Button>
                  <Button size="sm" onClick={() => setOpen({ kind: 'add', m })}>
                    {t('Añadir o quitar')}
                  </Button>
                  {rate && saved.family.showPoints && (
                    <Button size="sm" icon="star" disabled={points < rate.stars} title={points < rate.stars ? t('No tiene estrellas suficientes.') : undefined} onClick={() => setOpen({ kind: 'stars', m })}>
                      {t('Cambiar estrellas')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {dialog && open.kind === 'pay' && <PayDialog {...dialog} balance={money.balances[open.m.id] ?? 0} />}
      {dialog && open.kind === 'add' && <AddDialog {...dialog} />}
      {dialog && open.kind === 'stars' && rate && <StarsDialog {...dialog} rate={rate} points={st.points[open.m.id] ?? 0} />}
    </Card>
  );
}

interface DialogProps {
  member: FamilyMember;
  currency: string;
  onClose: () => void;
  onDone: (s: FamilyAdminState) => void;
}

/** A small form in a dialog: Cancel, and one button that sends it. */
function MoneyDialog({ title, action, busy, valid, onClose, onSubmit, children }: { title: string; action: string; busy: boolean; valid: boolean; onClose: () => void; onSubmit: () => void; children: preact.ComponentChildren }) {
  const submit = (e?: Event) => {
    e?.preventDefault();
    if (valid && !busy) onSubmit();
  };
  return (
    <Modal
      title={title}
      icon="coins"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" loading={busy} disabled={!valid} onClick={() => submit()}>
            {action}
          </Button>
        </>
      }
    >
      <form class="fam-adjust" onSubmit={submit}>
        {children}
        {/* Enter in a field sends the form (its button is in the footer, outside it) */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Money handed over: the whole balance unless another amount is typed; more than there is asks first. */
function PayDialog({ member, currency, onClose, onDone, balance }: DialogProps & { balance: number }) {
  const [amount, setAmount] = useState(balance > 0 ? Math.min(balance, MAX_AMOUNT) : NaN);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = amountOk(amount, currency);
  const pay = async (force = false) => {
    setBusy(true);
    try {
      const r = await api.familyMoney({ memberId: member.id, kind: 'payout', amount, note: note.trim() || undefined, ...(force ? { force } : {}) });
      onDone(r.state);
      toast(t('Pagado: {amount}', { amount: say(amount, currency) }));
      onClose();
    } catch (e) {
      if (!force && (e as ApiError).status === 409) {
        const ok = await confirmDialog({
          title: t('No tiene tanto'),
          body: t('{name} tiene {have} y vas a pagar {amount}. Lo que falta queda como adelanto.', { name: member.name, have: say(balance, currency), amount: say(amount, currency) }),
          confirm: t('Pagar igualmente'),
        });
        if (ok) await pay(true);
      } else toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <MoneyDialog title={t('Pagar a {name}', { name: member.name })} action={t('Pagar')} busy={busy} valid={valid} onClose={onClose} onSubmit={() => void pay()}>
      <Field label={t('Cantidad')} hint={valid ? t('Tiene {amount}. Dale el dinero y apúntalo aquí.', { amount: say(balance, currency) }) : amountError(currency)}>
        <AmountInput value={amount} currency={currency} error={!valid} onValue={setAmount} />
      </Field>
      <Field label={t('Nota (opcional)')}>
        <TextInput value={note} onValue={setNote} maxLength={MAX_MONEY_NOTE} placeholder={t('Ej.: Para el cine')} />
      </Field>
    </MoneyDialog>
  );
}

/** Money added or taken off by hand. */
function AddDialog({ member, currency, onClose, onDone }: DialogProps) {
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState(NaN);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = amountOk(amount, currency);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.familyMoney({ memberId: member.id, kind: 'add', amount: sign * amount, note: note.trim() || undefined });
      onDone(r.state);
      toast(t('Saldo cambiado'));
      onClose();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <MoneyDialog title={t('Dinero de {name}', { name: member.name })} action={sign > 0 ? t('Añadir') : t('Quitar')} busy={busy} valid={valid} onClose={onClose} onSubmit={() => void save()}>
      <Segmented full value={sign} options={[{ value: 1 as const, label: t('Añadir') }, { value: -1 as const, label: t('Quitar') }]} onChange={setSign} />
      <Field label={t('Cantidad')} hint={valid ? undefined : amountError(currency)}>
        <AmountInput value={amount} currency={currency} onValue={setAmount} />
      </Field>
      <Field label={t('Motivo (opcional)')}>
        <TextInput value={note} onValue={setNote} maxLength={MAX_MONEY_NOTE} placeholder={t('Ej.: Regalo de la abuela')} />
      </Field>
    </MoneyDialog>
  );
}

/** Stars into money, a whole number of times the rate. */
function StarsDialog({ member, currency, onClose, onDone, rate, points }: DialogProps & { rate: { stars: number; amount: number }; points: number }) {
  const [stars, setStars] = useState(rate.stars);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.familyMoneyExchange({ memberId: member.id, stars });
      onDone(r.state);
      toast(t('Estrellas cambiadas por dinero'));
      onClose();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <MoneyDialog title={t('Estrellas de {name}', { name: member.name })} action={t('Cambiar')} busy={busy} valid onClose={onClose} onSubmit={() => void save()}>
      <Field label={t('Estrellas que se cambian')} hint={t('tiene {n} ⭐', { n: points })}>
        <Select value={stars} options={moneySteps(rate, points).map((s) => ({ value: s.stars, label: `${s.stars} ⭐ = ${say(s.amount, currency)}` }))} onChange={setStars} />
      </Field>
    </MoneyDialog>
  );
}

function entryText(e: FamilyMoneyEntry): string {
  if (e.kind === 'allowance') return e.date ? t('Paga del {date}', { date: fmtDay(e.date, { weekday: false }) }) : t('Paga');
  if (e.kind === 'stars') return t('{stars} ⭐ cambiadas', { stars: e.stars ?? 0 });
  if (e.kind === 'payout') return t('Dado en mano');
  return e.amount < 0 ? t('Dinero quitado') : t('Dinero añadido');
}

/** Everything that changed a balance, newest first, with undo. */
function MoneyHistory({ saved, fam }: Live) {
  const { st, run } = fam;
  const [busy, setBusy] = useState('');
  if (!st?.money) return null;
  const { currency } = saved.family.money!;
  const members = new Map(saved.family.members.map((x) => [x.id, x]));
  return (
    <Card id="fam-money-history" scope="global" title={t('Historial')} icon="history" desc={t('Lo que se ha sumado, quitado y pagado. Deshacer un cambio de estrellas también las devuelve.')}>
      {st.money.entries.length === 0 ? (
        <p class="muted small">{t('Todavía no hay nada.')}</p>
      ) : (
        <ul class="fam-history fam-money__history">
          {st.money.entries.map((e) => {
            const m = members.get(e.memberId);
            return (
              <li key={e.id}>
                {m ? <Avatar m={m} size={24} /> : <span class="fam-avatar" style={{ width: '24px', height: '24px' }} />}
                <span class="fam-history__text">
                  <strong>{m?.name ?? t('Persona borrada')}</strong> {entryText(e)}
                  {e.note && ` · ${e.note}`}
                </span>
                <span class={`fam-history__delta ${e.amount < 0 ? 'is-neg' : ''}`}>{say(e.amount, currency, true)}</span>
                <span class="muted small fam-history__when" title={fmtDateTime(e.at)}>
                  {relTime(e.at)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busy === e.id}
                  onClick={async () => {
                    setBusy(e.id);
                    await run(api.familyMoneyUndo(e.id), t('Deshecho'));
                    setBusy('');
                  }}
                >
                  {t('Deshacer')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
