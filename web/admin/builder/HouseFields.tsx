// The options of the Wifi de invitados and Nota cards that are not in the config: the network's password (a secret of
// the server, /api/admin/wifi) and the notes (/api/admin/notes). Both are saved at once, apart from the screen.
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_NOTES, NOTE_NAME_MAX, NOTE_TEXT_MAX } from '../../../server/core/notesCore.js';
import { cleanSsid, wifiPasswordOk } from '../../../server/core/wifiCore.js';
import type { AdminNote, CanvasItem } from '../../shared/types';
import { api } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Field, Select, Textarea, TextInput } from '../components/ui';
import { t } from '../i18n';

/** The password of the card's network: saved with a button, never shown again. */
export function WifiPassword({ item }: { item: CanvasItem }) {
  const p = item.props as { ssid?: string; security?: string };
  const ssid = cleanSsid(p.ssid);
  const [saved, setSaved] = useState<string[] | null>(null);
  const [edit, setEdit] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.wifi().then((r) => setSaved(r.saved)).catch(() => setSaved([]));
  }, []);
  useEffect(() => setEdit(false), [ssid]);
  if (p.security === 'open') return null;
  const has = !!saved?.includes(ssid);
  const put = async (pw: string) => {
    setBusy(true);
    try {
      setSaved((await api.setWifi(ssid, pw)).saved);
      setEdit(false);
      setValue('');
      toast(pw ? t('Contraseña guardada') : t('Contraseña quitada'));
    } catch {
      toast(t('No se ha podido guardar la contraseña.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  const bad = value !== '' && !wifiPasswordOk(value);
  return (
    <Field label={t('Contraseña de la red')} hint={t('Se guarda en el servidor, con este nombre de red. A la pantalla solo le llega el código.')} error={bad && value.length > 7 ? t('De 8 a 63 letras, números o signos, sin tildes.') : undefined}>
      {!ssid ? (
        <p class="muted small">{t('Escribe antes el nombre de la red.')}</p>
      ) : has && !edit ? (
        <div class="search-row">
          <span class="wx-key-saved"><Icon name="check" size={14} /> {t('Contraseña guardada')}</span>
          <Button onClick={() => setEdit(true)}>{t('Cambiar')}</Button>
          <Button variant="danger" loading={busy} onClick={() => void put('')}>{t('Quitar')}</Button>
        </div>
      ) : (
        <div class="search-row">
          <TextInput type="password" autocomplete="off" value={value} maxLength={64} aria-label={t('Contraseña de la red')} onValue={setValue} />
          <Button variant="primary" loading={busy} disabled={!wifiPasswordOk(value)} onClick={() => void put(value)}>{t('Guardar')}</Button>
        </div>
      )}
    </Field>
  );
}

const SAVE_MS = 700;

/** Which note the card shows, and the note itself: its text is saved while it is written. */
export function NoteField({ item, put }: { item: CanvasItem; put: (id: string) => void }) {
  const id = String((item.props as { note?: string }).note ?? '');
  const [notes, setNotes] = useState<AdminNote[] | null>(null);
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'error'>('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draft = useRef<{ id: string; name: string; text: string } | null>(null);
  const load = () => api.notes().then((r) => setNotes(r.notes)).catch(() => setNotes((n) => n ?? []));
  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const d = draft.current;
    draft.current = null;
    if (!d) return;
    setState('saving');
    try {
      await api.putNote(d.id, { name: d.name, text: d.text });
      setState('saved');
    } catch {
      setState('error');
    }
  };
  useEffect(() => {
    void load();
    // what was being written when the card is left is saved too
    return () => void flush();
  }, []);
  const note = notes?.find((n) => n.id === id);
  const write = (p: Partial<Pick<AdminNote, 'name' | 'text'>>) => {
    if (!note) return;
    const next = { ...note, ...p };
    setNotes((l) => l!.map((n) => (n.id === id ? next : n)));
    draft.current = { id, name: next.name, text: next.text };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_MS);
  };
  const pick = (v: string) => void flush().then(() => put(v));
  const create = async () => {
    try {
      await flush();
      const r = await api.addNote({ name: t('Nota {n}', { n: (notes?.length ?? 0) + 1 }), text: '' });
      setNotes((l) => [...(l ?? []), r.note]);
      put(r.note.id);
    } catch {
      toast(t('No se ha podido crear la nota.'), 'error');
    }
  };
  const clear = async () => {
    if (!note || !(await confirmDialog({ title: t('¿Borrar el dibujo?'), body: t('El texto se queda.'), confirm: t('Borrar'), danger: true }))) return;
    await flush();
    await api.putNote(note.id, { clear: true }).catch(() => toast(t('No se ha podido guardar la nota.'), 'error'));
    void load();
  };
  const remove = async () => {
    if (!note || !(await confirmDialog({ title: t('¿Borrar la nota {name}?', { name: note.name }), body: t('Desaparece de todas las pantallas que la muestran.'), confirm: t('Borrar'), danger: true }))) return;
    draft.current = null;
    try {
      await api.deleteNote(note.id);
      put('');
      void load();
    } catch {
      toast(t('No se ha podido guardar la nota.'), 'error');
    }
  };
  return (
    <>
      <Field label={t('Nota')} hint={t('Varias pantallas pueden mostrar la misma nota.')}>
        <div class="search-row">
          {(notes?.length ?? 0) > 0 && (
            <Select value={note ? id : ''} options={[...(note ? [] : [{ value: '', label: t('Elige una nota') }]), ...notes!.map((n) => ({ value: n.id, label: n.name || n.text.slice(0, 30) || t('Sin nombre') }))]} onChange={pick} />
          )}
          <Button icon="plus" disabled={!notes || notes.length >= MAX_NOTES} onClick={() => void create()}>{t('Nueva nota')}</Button>
        </div>
      </Field>
      {note && (
        <>
          <Field label={t('Nombre')} hint={t('Solo se ve aquí.')}>
            <TextInput value={note.name} maxLength={NOTE_NAME_MAX} onValue={(v) => write({ name: v })} />
          </Field>
          <Field
            label={t('Texto')}
            hint={state === 'error' ? undefined : state === 'saving' ? t('Guardando…') : state === 'saved' ? t('Guardado') : t('Se guarda mientras escribes y cambia en las pantallas al momento.')}
            error={state === 'error' ? t('No se ha podido guardar la nota.') : undefined}
          >
            <Textarea value={note.text} rows={4} maxLength={NOTE_TEXT_MAX} onValue={(v) => write({ text: v })} />
          </Field>
          <div class="search-row">
            <Button size="sm" disabled={!note.strokes.length} onClick={() => void clear()}>{t('Borrar el dibujo')}</Button>
            <Button size="sm" variant="danger" onClick={() => void remove()}>{t('Borrar la nota')}</Button>
          </div>
        </>
      )}
    </>
  );
}
