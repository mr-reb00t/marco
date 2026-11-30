// Shared chores (#53), the pure rules (familyCore.js): taking turns (the turn follows completions, not the calendar)
// and up for grabs (optional, the first to do it gets the stars), in the config, the toggles, the progress and what a
// TV or a phone gets. Routines of one person stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeFamily, choresForDay, grabsForDay, turnOf, todayProgress, pointsOf, emptyState, applyToggle, displayFamily, phoneFamily,
} from '../core/familyCore.js';
import { defaultScreenProfile } from '../core/defaults.js';
import { addDays } from '../core/lib/tz.js';

// 2026-10-12 is a Monday.
const MON = '2026-10-12';
const at = (d, h = '08') => `${d}T${h}:00:00.000Z`;

function family() {
  const errors = [];
  const f = sanitizeFamily({
    enabled: true,
    members: [
      { id: 'm_alex', name: 'Alex', kid: true },
      { id: 'm_sam', name: 'Sam', kid: true },
      { id: 'm_kim', name: 'Kim', kid: true },
      { id: 'm_dad', name: 'Dad', kid: false },
    ],
    chores: [
      { id: 'h_bed', memberId: 'm_alex', title: 'Make your bed', emoji: '🛏️', slot: 'morning', points: 1 },
      { id: 'h_dish', kind: 'turns', memberIds: ['m_alex', 'm_sam'], memberId: 'm_sam', title: 'Dishwasher', emoji: '🍽️', points: 2 },
      { id: 'h_plants', kind: 'grabs', memberIds: ['m_alex', 'm_sam', 'm_kim'], title: 'Water the plants', emoji: '🪴', points: 3 },
      { id: 'h_sat', kind: 'grabs', memberIds: ['m_kim'], title: 'Car', days: [6], points: 1 },
    ],
  }, (path, message) => errors.push({ path, message }));
  assert.deepEqual(errors, []);
  return f;
}
const tick = (f, s, o) => {
  const r = applyToggle(f, s, { date: MON, done: true, by: 'display', at: at(o.date ?? MON), ...o });
  assert.equal(r.error, undefined, JSON.stringify(r));
  return r.state;
};

test('config: a routine keeps its shape; shared chores keep kind and people, unknown people drop, too few is an error', () => {
  const f = family();
  assert.deepEqual(Object.keys(f.chores[0]), ['id', 'memberId', 'title', 'emoji', 'days', 'slot', 'points', 'enabled']);
  assert.deepEqual(f.chores[1].memberIds, ['m_alex', 'm_sam']);
  assert.equal(f.chores[1].memberId, 'm_sam', 'who starts');
  assert.equal(f.chores[2].kind, 'grabs');
  assert.equal(f.chores[2].memberId, 'm_alex', 'a grab is nobody\'s: the first person stands in');
  const errors = [];
  const g = sanitizeFamily({
    members: [{ id: 'm_a', name: 'A' }, { id: 'm_b', name: 'B' }],
    chores: [
      { id: 'h_1', kind: 'turns', memberIds: ['m_a', 'm_gone'], title: 'T' },
      { id: 'h_2', kind: 'grabs', memberIds: ['m_gone'], title: 'G' },
      { id: 'h_3', kind: 'weird', memberId: 'm_a', title: 'W' },
      { id: 'h_4', kind: 'turns', memberIds: ['m_b', 'm_a', 'm_b'], memberId: 'm_gone', title: 'Dup' },
    ],
  }, (path, message) => errors.push({ path, message }));
  assert.deepEqual(errors.map((e) => e.path), ['family.chores[0].memberIds', 'family.chores[1].memberIds', 'family.chores[2].kind']);
  assert.equal(g.chores.find((c) => c.id === 'h_2'), undefined, 'a grab nobody may do goes');
  assert.equal(g.chores.find((c) => c.id === 'h_3').kind, undefined, 'an unknown kind is a routine');
  assert.deepEqual(g.chores.find((c) => c.id === 'h_4'), {
    id: 'h_4', memberId: 'm_b', title: 'Dup', emoji: '⭐', days: [], slot: 'any', points: 1, enabled: true, kind: 'turns', memberIds: ['m_b', 'm_a'],
  });
});

test('turns: who starts, then whoever comes after the last one who did it, whatever the days between', () => {
  const f = family();
  const dish = f.chores[1];
  let s = emptyState();
  assert.deepEqual(turnOf(dish, s, MON), { turn: 'm_sam', done: false, next: 'm_alex' });
  // nobody did it on Monday: still Sam's turn on Tuesday
  assert.equal(turnOf(dish, s, addDays(MON, 1)).turn, 'm_sam');
  s = tick(f, s, { choreId: 'h_dish', date: addDays(MON, 1) });
  assert.deepEqual(turnOf(dish, s, addDays(MON, 1)), { turn: 'm_sam', done: true, next: 'm_alex' });
  assert.equal(s.completions[addDays(MON, 1)].h_dish.memberId, 'm_sam');
  assert.equal(s.completions[addDays(MON, 1)].h_dish.points, 2);
  // three days later it is Alex's
  assert.deepEqual(turnOf(dish, s, addDays(MON, 4)), { turn: 'm_alex', done: false, next: 'm_sam' });
  s = tick(f, s, { choreId: 'h_dish', date: addDays(MON, 4) });
  assert.equal(turnOf(dish, s, addDays(MON, 5)).turn, 'm_sam');
  // undone: the turn is Alex's again
  const r = applyToggle(f, s, { choreId: 'h_dish', date: addDays(MON, 4), done: false, by: 'display', at: at(addDays(MON, 4)) });
  assert.equal(r.changed, true);
  assert.equal(turnOf(dish, r.state, addDays(MON, 5)).turn, 'm_alex');
  // it shows in the list of whoever's turn it is, and counts for them only
  const day = addDays(MON, 5);
  assert.deepEqual(choresForDay(f, day, null, r.state).map((c) => `${c.id}:${c.memberId}`), ['h_bed:m_alex', 'h_dish:m_alex']);
  assert.deepEqual(choresForDay(f, day, ['m_sam'], r.state), []);
  assert.deepEqual(todayProgress(f, r.state, day).m_alex, { done: 0, total: 2 });
  assert.deepEqual(todayProgress(f, r.state, day).m_sam, { done: 0, total: 0 });
});

test('turns: someone else can do it this time (the turn goes on from them); only the admin moves a done one', () => {
  const f = family();
  let s = tick(f, emptyState(), { choreId: 'h_dish', memberId: 'm_alex' });
  assert.equal(s.completions[MON].h_dish.memberId, 'm_alex');
  assert.equal(turnOf(f.chores[1], s, addDays(MON, 1)).turn, 'm_sam');
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'phone', at: at(MON), memberId: 'm_sam' }), { error: 'taken' });
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'admin', at: at(MON), memberId: 'm_kim' }), { error: 'unknown_member' });
  const r = applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'admin', at: at(MON), memberId: 'm_sam' });
  assert.equal(r.changed, true);
  s = r.state;
  assert.equal(s.completions[MON].h_dish.memberId, 'm_sam');
  assert.deepEqual(pointsOf(f, s), { m_alex: 0, m_sam: 2, m_kim: 0 }, 'the stars moved with it');
  // ticking it again is a no-op
  assert.equal(applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'display', at: at(MON) }).changed, false);
});

test('up for grabs: needs who did it, the first one keeps it, never part of anyone\'s progress', () => {
  const f = family();
  let s = emptyState();
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: true, by: 'phone', at: at(MON) }), { error: 'unknown_member' });
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: true, by: 'phone', at: at(MON), memberId: 'm_dad' }), { error: 'unknown_member' });
  s = tick(f, s, { choreId: 'h_plants', memberId: 'm_kim', by: 'phone' });
  assert.deepEqual(pointsOf(f, s), { m_alex: 0, m_sam: 0, m_kim: 3 });
  // the second kid is too late; ticking it again for the same kid changes nothing
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: true, by: 'display', at: at(MON), memberId: 'm_sam' }), { error: 'taken' });
  assert.equal(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: true, by: 'display', at: at(MON), memberId: 'm_kim' }).changed, false);
  // only Kim (or the admin) unticks it
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: false, by: 'display', at: at(MON) }), { error: 'taken' });
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: false, by: 'phone', at: at(MON), memberId: 'm_sam' }), { error: 'taken' });
  assert.equal(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: false, by: 'phone', at: at(MON), memberId: 'm_kim' }).changed, true);
  assert.equal(applyToggle(f, s, { choreId: 'h_plants', date: MON, done: false, by: 'admin', at: at(MON) }).changed, true);
  // optional: no one's routine, no one's progress
  assert.equal(choresForDay(f, MON, null, s).some((c) => c.id === 'h_plants'), false);
  assert.deepEqual(todayProgress(f, s, MON).m_kim, { done: 0, total: 0 });
  assert.deepEqual(grabsForDay(f, MON).map((c) => c.id), ['h_plants']);
  assert.deepEqual(grabsForDay(f, addDays(MON, 5)).map((c) => c.id), ['h_plants', 'h_sat']);
  assert.deepEqual(grabsForDay(f, addDays(MON, 5), ['m_alex']).map((c) => c.id), ['h_plants']);
});

test('what a TV and a phone get: the turn and who is next; the grabs only when there are some', () => {
  const f = family();
  const cfg = { family: f };
  const screen = defaultScreenProfile({ id: 's_1', slug: 'kids', name: 'Kids' });
  screen.family = { memberIds: ['m_alex', 'm_sam'], touch: true, showQr: false };
  let s = tick(f, emptyState(), { choreId: 'h_dish' });
  s = tick(f, s, { choreId: 'h_plants', memberId: 'm_kim' });
  const tv = displayFamily(cfg, screen, s, { today: MON, hhmm: '09:00' });
  const dish = tv.chores.find((c) => c.id === 'h_dish');
  assert.deepEqual(dish, { id: 'h_dish', memberId: 'm_sam', title: 'Dishwasher', emoji: '🍽️', slot: 'any', points: 2, done: true, kind: 'turns', next: 'm_alex' });
  assert.deepEqual(Object.keys(tv.chores.find((c) => c.id === 'h_bed')), ['id', 'memberId', 'title', 'emoji', 'slot', 'points', 'done'], 'a routine as before');
  // Kim is not on this screen: who did it shows, Kim is not offered
  assert.deepEqual(tv.grabs, [{ id: 'h_plants', title: 'Water the plants', emoji: '🪴', slot: 'any', points: 3, memberIds: ['m_alex', 'm_sam'], done: true, doneBy: 'm_kim' }]);
  const phone = phoneFamily(cfg, s, { today: MON, hhmm: '09:00' });
  assert.equal(phone.grabs.length, 1);
  assert.deepEqual(phone.grabs[0].memberIds, ['m_alex', 'm_sam', 'm_kim']);
  // privacy 'hide': nothing of it
  const hidden = displayFamily({ family: { ...f, privacy: 'hide' } }, screen, s, { today: MON, private: true });
  assert.equal(hidden.grabs, undefined);
  // no shared chores at all: the same keys as before #53
  const plain = { family: { ...f, chores: [f.chores[0]] } };
  assert.equal('grabs' in displayFamily(plain, screen, emptyState(), { today: MON }), false);
  assert.equal('grabs' in phoneFamily(plain, emptyState(), { today: MON }), false);
});
