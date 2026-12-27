// The kitchen timers of the house on a phone (the family page and a person's own page): see them, set one, stop one.
// Nothing shows while no screen of the house uses timers. The server is routes/touch.js timersPhone; the times are
// followed with the phone's own monotonic clock, so a phone with a wrong clock shows them right.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { KitchenTimer, Lang, TimerOp, TimersAnswer, TimersState } from '../shared/types';
import './timers.css';

type Call = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;
const TEXTS: Record<Lang, { title: string; none: string; other: string; name: string; start: string; pause: string; resume: string; stop: string; done: string; failed: string; plus: string; minutes: string }> = {
  es: { title: 'Temporizadores de cocina', none: 'Ninguno en marcha. Suenan en las pantallas de casa.', other: 'Otro tiempo', name: 'Nombre (opcional)', start: 'Empezar', pause: 'Pausar', resume: 'Seguir', stop: 'Parar', done: '¡Tiempo!', failed: 'No se pudo hacer. Inténtalo otra vez.', plus: '+1 min', minutes: 'Minutos' },
  en: { title: 'Kitchen timers', none: 'None running. They ring on the screens of the house.', other: 'Another time', name: 'Name (optional)', start: 'Start', pause: 'Pause', resume: 'Go on', stop: 'Stop', done: "Time's up!", failed: 'That did not work. Try again.', plus: '+1 min', minutes: 'Minutes' },
  pt: { title: 'Temporizadores de cozinha', none: 'Nenhum a contar. Tocam nos ecrãs da casa.', other: 'Outro tempo', name: 'Nome (opcional)', start: 'Começar', pause: 'Pausar', resume: 'Continuar', stop: 'Parar', done: 'Acabou o tempo!', failed: 'Não foi possível. Tente outra vez.', plus: '+1 min', minutes: 'Minutos' },
  nl: { title: 'Kookwekkers', none: 'Er loopt er geen. Ze gaan af op de schermen in huis.', other: 'Andere tijd', name: 'Naam (optioneel)', start: 'Starten', pause: 'Pauzeren', resume: 'Verder', stop: 'Stoppen', done: 'Tijd is om!', failed: 'Dat lukte niet. Probeer het opnieuw.', plus: '+1 min', minutes: 'Minuten' },
  da: { title: 'Køkkenure', none: 'Ingen i gang. De ringer på husets skærme.', other: 'En anden tid', name: 'Navn (valgfrit)', start: 'Start', pause: 'Pause', resume: 'Fortsæt', stop: 'Stop', done: 'Tiden er gået!', failed: 'Det virkede ikke. Prøv igen.', plus: '+1 min', minutes: 'Minutter' },
  pl: { title: 'Minutniki kuchenne', none: 'Żaden nie działa. Dzwonią na domowych ekranach.', other: 'Inny czas', name: 'Nazwa (opcjonalnie)', start: 'Start', pause: 'Wstrzymaj', resume: 'Wznów', stop: 'Zatrzymaj', done: 'Czas minął!', failed: 'Nie udało się. Spróbuj ponownie.', plus: '+1 min', minutes: 'Minuty' },
  de: { title: 'Küchentimer', none: 'Keiner läuft. Sie klingeln auf den Bildschirmen im Haus.', other: 'Andere Zeit', name: 'Name (optional)', start: 'Starten', pause: 'Pause', resume: 'Weiter', stop: 'Stopp', done: 'Zeit ist um!', failed: 'Das hat nicht geklappt. Versuche es noch einmal.', plus: '+1 Min.', minutes: 'Minuten' },
  fr: { title: 'Minuteurs de cuisine', none: 'Aucun en cours. Ils sonnent sur les écrans de la maison.', other: 'Autre durée', name: 'Nom (facultatif)', start: 'Démarrer', pause: 'Pause', resume: 'Reprendre', stop: 'Arrêter', done: 'C’est l’heure !', failed: 'Cela n’a pas marché. Réessayez.', plus: '+1 min', minutes: 'Minutes' },
  it: { title: 'Timer da cucina', none: 'Nessuno in corso. Suonano sugli schermi di casa.', other: 'Altro tempo', name: 'Nome (facoltativo)', start: 'Avvia', pause: 'Pausa', resume: 'Riprendi', stop: 'Ferma', done: 'Tempo scaduto!', failed: 'Non ha funzionato. Riprova.', plus: '+1 min', minutes: 'Minuti' },
  ca: { title: 'Temporitzadors de cuina', none: 'Cap en marxa. Sonen a les pantalles de casa.', other: 'Un altre temps', name: 'Nom (opcional)', start: 'Comença', pause: 'Pausa', resume: 'Continua', stop: 'Atura', done: "S'ha acabat el temps!", failed: "No s'ha pogut fer. Torna-ho a provar.", plus: '+1 min', minutes: 'Minuts' },
};
const PRESETS = [3, 5, 10, 15, 30];
const POLL_MS = 8000;

const id = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
const span = (ms: number) => { const m = Math.round(ms / 60_000); return m ? `${m} min` : `${Math.round(ms / 1000)} s`; };

/** `wrap` puts it in the page's own card, with its title. `names` false: this phone may not name its timers. */
export function TimersCard({ call, base, lang, names = true, wrap }: { call: Call; base: string; lang: Lang; names?: boolean; wrap: (title: string, body: preact.ComponentChildren) => preact.JSX.Element }) {
  const tx = TEXTS[lang] ?? TEXTS.en;
  const [st, setSt] = useState<(TimersState & { at: number }) | null>(null);
  const [, tick] = useState(0);
  const [other, setOther] = useState(false);
  const [min, setMin] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState(false);
  const seq = useRef(0);
  const take = (s: TimersState) => setSt({ ...s, at: performance.now() });
  const load = () => {
    const n = ++seq.current;
    call<TimersState>('GET', base).then((s) => { if (n === seq.current) take(s); }, () => undefined);
  };
  useEffect(() => {
    load();
    const poll = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const second = setInterval(() => tick((x) => x + 1), 500);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(poll); clearInterval(second); document.removeEventListener('visibilitychange', back); };
  }, []);
  if (!st || st.off) return null;
  const now = st.now + performance.now() - st.at;
  const left = (t: KitchenTimer) => t.left ?? (t.endsAt ?? 0) - now;
  const send = async (op: TimerOp) => {
    setErr(false);
    seq.current++;
    try {
      const r = await call<TimersAnswer>('POST', base, { ops: [{ ...op, oid: id() }] });
      take(r.state);
      if (r.results.some((x) => 'error' in x)) setErr(true);
    } catch {
      setErr(true);
    }
  };
  const start = (m: number) => {
    void send({ op: 'start', id: `tm_${id()}`, ms: Math.round(m * 60_000), ...(name.trim() ? { name: name.trim() } : {}) });
    setOther(false);
    setMin('');
    setName('');
  };
  const minutes = Number(min.replace(',', '.'));
  const list = [...st.items].sort((a, b) => left(a) - left(b));
  return wrap(tx.title, (
    <div class="tmr">
      {list.length === 0 && <p class="tmr-none">{tx.none}</p>}
      {list.map((t) => {
        const ms = left(t);
        const over = ms <= 0 && t.left === undefined;
        return (
          <div key={t.id} class={`tmr-row${over ? ' is-over' : t.left !== undefined ? ' is-paused' : ''}`}>
            <span class="tmr-n">{t.name || span(t.ms)}</span>
            <b>{over ? tx.done : clock(ms)}</b>
            <span class="tmr-b">
              <button type="button" onClick={() => void send({ op: 'add', id: t.id, ms: 60_000 })} aria-label={tx.plus}>+1</button>
              {!over && <button type="button" onClick={() => void send({ op: t.left !== undefined ? 'resume' : 'pause', id: t.id })} aria-label={t.left !== undefined ? tx.resume : tx.pause}>{t.left !== undefined ? '▶' : '❚❚'}</button>}
              <button type="button" onClick={() => void send({ op: 'stop', id: t.id })} aria-label={tx.stop}>✕</button>
            </span>
          </div>
        );
      })}
      <div class="tmr-new">
        {PRESETS.map((m) => <button type="button" key={m} onClick={() => start(m)}>{m}<small>min</small></button>)}
        <button type="button" aria-expanded={other} onClick={() => setOther(!other)}>{tx.other}</button>
      </div>
      {other && (
        <form class="tmr-other" onSubmit={(e) => { e.preventDefault(); if (minutes > 0) start(minutes); }}>
          <input inputMode="decimal" value={min} placeholder={tx.minutes} aria-label={tx.minutes} onInput={(e) => setMin(e.currentTarget.value)} />
          {names && <input value={name} maxLength={40} placeholder={tx.name} aria-label={tx.name} onInput={(e) => setName(e.currentTarget.value)} />}
          <button type="submit" disabled={!(minutes >= 0.1 && minutes <= 1440)}>{tx.start}</button>
        </form>
      )}
      {err && <p class="tmr-err" role="alert">{tx.failed}</p>}
    </div>
  ));
}
