// Chores (#53), the pure rules (familyCore.js): apart from the routines and without a time of day; one person's,
// taken in turns (the turn follows completions, not the calendar) or up for grabs (optional, the first to do it gets
// the stars); how they come back (on their days, late until the next one; after they are done, at once, a while later
// or when a parent says so; once on a day), a parent's skip, turn and ready, the progress and what a TV or a phone
// gets. Routines stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeFamily, sanitizeState, pruneState, choresForDay, choresOn, chorePlace, todayProgress, pointsOf, emptyState, applyToggle,
  applyChore, displayFamily, phoneFamily, adminFamily, LATE_DAYS,
} from '../core/familyCore.js';
import { defaultScreenProfile } from '../core/defaults.js';
import { addDays } from '../core/lib/tz.js';

// 2026-10-12 is a Monday.
const MON = '2026-10-12';
const at = (d, h = '08', mi = '00') => `${d}T${h}:${mi}:00.000Z`;
const clock = (d, h = '12') => ({ today: d, now: at(d, h) });

function family(extra = []) {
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
      ...extra,
    ],
  }, (path, message) => errors.push({ path, message }));
  assert.deepEqual(errors, []);
  return f;
}
const chore = (f, id) => f.chores.find((c) => c.id === id);
const place = (f, s, id, d, h) => chorePlace(chore(f, id), s, clock(d, h));
const tick = (f, s, o) => {
  const d = o.date ?? MON;
  const r = applyToggle(f, s, { date: d, today: d, done: true, by: 'display', at: at(d), ...o });
  assert.equal(r.error, undefined, JSON.stringify(r));
  return r.state;
};
const act = (f, s, o) => {
  const d = o.date ?? MON;
  const r = applyChore(f, s, { date: d, today: d, at: at(d, '09'), ...o });
  assert.equal(r.error, undefined, JSON.stringify(r));
  return r.state;
};

test('config: a routine keeps its shape; chores keep kind and people, have no time of day, and how they come back', () => {
  const f = family([
    { id: 'h_room', kind: 'solo', memberId: 'm_kim', title: 'Tidy your room', slot: 'evening', days: [6], due: '18:00', from: MON },
    { id: 'h_trash', kind: 'turns', memberIds: ['m_alex', 'm_sam'], title: 'Trash', repeat: 'done', again: 90 },
    { id: 'h_dog', kind: 'turns', memberIds: ['m_alex', 'm_sam'], title: 'Dog', repeat: 'done', ready: 'parent', again: 30 },
    { id: 'h_gift', kind: 'solo', memberId: 'm_sam', title: 'Gift card', repeat: 'once', date: '2026-10-20' },
  ]);
  assert.deepEqual(Object.keys(f.chores[0]), ['id', 'memberId', 'title', 'emoji', 'days', 'slot', 'points', 'enabled']);
  assert.deepEqual(f.chores[1].memberIds, ['m_alex', 'm_sam']);
  assert.equal(f.chores[1].memberId, 'm_sam', 'who starts');
  assert.equal(f.chores[2].memberId, 'm_alex', 'a grab is nobody\'s: the first person stands in');
  assert.deepEqual(chore(f, 'h_room'), {
    id: 'h_room', memberId: 'm_kim', title: 'Tidy your room', emoji: '⭐', days: [6], slot: 'any', points: 1, enabled: true, kind: 'solo', from: MON, due: '18:00',
  });
  assert.deepEqual([chore(f, 'h_trash').repeat, chore(f, 'h_trash').again, chore(f, 'h_trash').ready], ['done', 90, undefined]);
  assert.deepEqual([chore(f, 'h_dog').ready, chore(f, 'h_dog').again], ['parent', undefined], 'a parent says when, not the clock');
  assert.equal(chore(f, 'h_gift').date, '2026-10-20');
  const errors = [];
  const g = sanitizeFamily({
    members: [{ id: 'm_a', name: 'A' }, { id: 'm_b', name: 'B' }],
    chores: [
      { id: 'h_1', kind: 'turns', memberIds: ['m_a', 'm_gone'], title: 'T' },
      { id: 'h_2', kind: 'grabs', memberIds: ['m_gone'], title: 'G' },
      { id: 'h_3', kind: 'weird', memberId: 'm_a', title: 'W' },
      { id: 'h_4', kind: 'turns', memberIds: ['m_b', 'm_a', 'm_b'], memberId: 'm_gone', title: 'Dup' },
      { id: 'h_5', kind: 'solo', memberId: 'm_a', title: 'O', repeat: 'once' },
      { id: 'h_6', kind: 'solo', memberId: 'm_a', title: 'D', due: '25:00', repeat: 'often' },
      { id: 'h_7', kind: 'solo', memberId: 'm_a', title: 'A', repeat: 'done', again: 99999, due: '10:00' },
      { id: 'h_8', kind: 'solo', memberId: 'm_gone', title: 'Gone' },
      { id: 'h_9', memberId: 'm_a', title: 'Routine', repeat: 'once', due: '10:00' },
    ],
  }, (path, message) => errors.push({ path, message }));
  assert.deepEqual(errors.map((e) => e.path), [
    'family.chores[0].memberIds', 'family.chores[1].memberIds', 'family.chores[2].kind', 'family.chores[4].date',
    'family.chores[5].repeat', 'family.chores[5].due', 'family.chores[6].again', 'family.chores[7].memberId',
  ]);
  assert.equal(g.chores.find((c) => c.id === 'h_2'), undefined, 'a grab nobody may do goes');
  assert.equal(g.chores.find((c) => c.id === 'h_3').kind, undefined, 'an unknown kind is a routine');
  assert.deepEqual(g.chores.find((c) => c.id === 'h_4'), {
    id: 'h_4', memberId: 'm_b', title: 'Dup', emoji: '⭐', days: [], slot: 'any', points: 1, enabled: true, kind: 'turns', memberIds: ['m_b', 'm_a'],
  });
  assert.equal(g.chores.find((c) => c.id === 'h_7').due, undefined, 'a chore that comes back after it is done has no time');
  assert.deepEqual(Object.keys(g.chores.find((c) => c.id === 'h_9')), ['id', 'memberId', 'title', 'emoji', 'days', 'slot', 'points', 'enabled'], 'a routine has none of it');
});

test('turns: who starts, then whoever comes after the last one who did it, whatever the days between', () => {
  const f = family();
  let s = emptyState();
  assert.deepEqual(place(f, s, 'h_dish', MON), { open: true, since: MON, late: false, turn: 'm_sam', next: 'm_alex' });
  // nobody did it on Monday: still Sam's turn on Tuesday (a daily chore is not late, it is today's)
  assert.equal(place(f, s, 'h_dish', addDays(MON, 1)).turn, 'm_sam');
  s = tick(f, s, { choreId: 'h_dish', date: addDays(MON, 1) });
  const done = place(f, s, 'h_dish', addDays(MON, 1));
  assert.deepEqual([done.open, done.turn, done.next], [false, 'm_sam', 'm_alex']);
  assert.equal(s.completions[addDays(MON, 1)].h_dish.points, 2);
  // three days later it is Alex's
  assert.equal(place(f, s, 'h_dish', addDays(MON, 4)).turn, 'm_alex');
  s = tick(f, s, { choreId: 'h_dish', date: addDays(MON, 4) });
  assert.equal(place(f, s, 'h_dish', addDays(MON, 5)).turn, 'm_sam');
  // undone: the turn is Alex's again
  const r = applyToggle(f, s, { choreId: 'h_dish', date: addDays(MON, 4), today: addDays(MON, 4), done: false, by: 'display', at: at(addDays(MON, 4)) });
  assert.equal(r.changed, true);
  assert.deepEqual(r.writes, [{ date: addDays(MON, 4), key: 'h_dish', entry: null, was: { date: addDays(MON, 4), key: 'h_dish', ...s.completions[addDays(MON, 4)].h_dish } }]);
  const day = addDays(MON, 5);
  assert.equal(place(f, r.state, 'h_dish', day).turn, 'm_alex');
  // a chore is not a routine; it is on the list of whoever's turn it is, and counts for them only
  assert.deepEqual(choresForDay(f, day).map((c) => c.id), ['h_bed']);
  assert.deepEqual(choresOn(f, r.state, clock(day)).map((x) => `${x.c.id}:${x.place.turn}`), ['h_dish:m_alex']);
  assert.deepEqual(choresOn(f, r.state, clock(day), ['m_sam']), []);
  assert.deepEqual(todayProgress(f, r.state, clock(day)).m_alex, { done: 0, total: 2 });
  assert.deepEqual(todayProgress(f, r.state, clock(day)).m_sam, { done: 0, total: 0 });
});

test('on its days: a chore nobody did stays, late, until its next day; done late, it is done that day', () => {
  const f = family([{ id: 'h_room', kind: 'solo', memberId: 'm_kim', title: 'Room', days: [6], due: '18:00', from: MON }]);
  const SAT = addDays(MON, 5);
  let s = emptyState();
  assert.equal(place(f, s, 'h_room', MON), null, 'not before its first day');
  assert.equal(place(family([{ ...chore(f, 'h_room'), from: undefined }]), s, 'h_room', MON).since, addDays(MON, -2), 'without a day it was added: last Saturday');
  assert.deepEqual(place(f, s, 'h_room', SAT), { open: true, since: SAT, late: false, turn: 'm_kim', next: 'm_kim' });
  const row = displayFamily({ family: f }, defaultScreenProfile({ id: 's', slug: 's', name: 'S' }), s, { today: SAT, at: at(SAT) }).chores.find((c) => c.id === 'h_room');
  assert.deepEqual(row, { id: 'h_room', memberId: 'm_kim', title: 'Room', emoji: '⭐', slot: 'any', points: 1, done: false, kind: 'solo', due: '18:00' });
  // Sunday to Friday: late (no time any more: it is late already)
  for (let k = 1; k <= 6; k++) assert.equal(place(f, s, 'h_room', addDays(SAT, k)).late, true, `day ${k}`);
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_room', date: addDays(SAT, 2), today: addDays(SAT, 3), done: true, by: 'admin', at: at(addDays(SAT, 3)) }), { error: 'not_today' }, 'only today');
  s = tick(f, s, { choreId: 'h_room', date: addDays(SAT, 3), by: 'phone' });
  assert.equal(place(f, s, 'h_room', addDays(SAT, 3)).open, false, 'done the day it was ticked');
  assert.equal(place(f, s, 'h_room', addDays(SAT, 4)), null, 'and gone the next');
  assert.equal(place(f, s, 'h_room', addDays(SAT, 7)).open, true, 'until its next day');
  // an up for grabs chore is never late: only on its days
  const g = family();
  assert.equal(place(g, emptyState(), 'h_sat', SAT).open, true);
  assert.equal(place(g, emptyState(), 'h_sat', addDays(SAT, 1)), null);
});

test('turns: someone else can do it this time (the turn goes on from them); only the admin moves a done one', () => {
  const f = family();
  let s = tick(f, emptyState(), { choreId: 'h_dish', memberId: 'm_alex' });
  assert.equal(s.completions[MON].h_dish.memberId, 'm_alex');
  assert.equal(place(f, s, 'h_dish', addDays(MON, 1)).turn, 'm_sam');
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'phone', at: at(MON), memberId: 'm_sam' }), { error: 'taken' });
  assert.deepEqual(applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'admin', at: at(MON), memberId: 'm_kim' }), { error: 'unknown_member' });
  const r = applyToggle(f, s, { choreId: 'h_dish', date: MON, done: true, by: 'admin', at: at(MON), memberId: 'm_sam' });
  assert.equal(r.changed, true);
  assert.equal(r.writes.length, 2, 'the old one goes, the new one comes');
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
  // optional: no one's list, no one's progress
  assert.equal(choresOn(f, s, clock(MON)).some((x) => x.c.id === 'h_plants'), false);
  assert.deepEqual(todayProgress(f, s, clock(MON)).m_kim, { done: 0, total: 0 });
  assert.deepEqual(choresOn(f, s, clock(MON), null, true).map((x) => x.c.id), ['h_plants']);
  const sat = addDays(MON, 5);
  assert.deepEqual(choresOn(f, s, clock(sat), null, true).map((x) => x.c.id), ['h_plants', 'h_sat']);
  assert.deepEqual(choresOn(f, s, clock(sat), ['m_alex'], true).map((x) => x.c.id), ['h_plants']);
});

test('again after it is done: right away the next turn is open (twice a day), a while later, or when a parent says so', () => {
  const f = family([
    { id: 'h_now', kind: 'turns', memberIds: ['m_alex', 'm_sam'], title: 'Dishwasher', repeat: 'done', points: 2 },
    { id: 'h_later', kind: 'solo', memberId: 'm_kim', title: 'Feed the cat', repeat: 'done', again: 120 },
    { id: 'h_parent', kind: 'turns', memberIds: ['m_alex', 'm_sam'], title: 'Trash', repeat: 'done', ready: 'parent' },
  ]);
  let s = emptyState();
  assert.equal(place(f, s, 'h_now', MON).turn, 'm_alex', 'never done: open, who starts');
  s = tick(f, s, { choreId: 'h_now' });
  assert.deepEqual(place(f, s, 'h_now', MON, '09'), { open: true, since: null, late: false, turn: 'm_sam', next: 'm_alex' }, 'back at once, Sam\'s turn');
  s = tick(f, s, { choreId: 'h_now', at: at(MON, '10') });
  assert.deepEqual(Object.keys(s.completions[MON]).sort(), ['h_now', 'h_now:2'], 'twice today');
  assert.deepEqual(pointsOf(f, s), { m_alex: 2, m_sam: 2, m_kim: 0 });
  assert.equal(place(f, s, 'h_now', addDays(MON, 3)).turn, 'm_alex', 'whatever the days between');
  // unticking takes back the last time of the day
  const un = applyToggle(f, s, { choreId: 'h_now', date: MON, today: MON, done: false, by: 'admin', at: at(MON, '11') });
  assert.deepEqual(Object.keys(un.state.completions[MON]), ['h_now']);
  // two hours later
  s = tick(f, s, { choreId: 'h_later', at: at(MON, '08') });
  const later = place(f, s, 'h_later', MON, '09');
  assert.deepEqual([later.open, later.turn, later.readyAt], [false, 'm_kim', at(MON, '10')]);
  assert.equal(place(f, s, 'h_later', MON, '10').open, true);
  assert.equal(place(f, s, 'h_later', addDays(MON, 1)).open, true);
  assert.equal(applyToggle(f, s, { choreId: 'h_later', date: MON, today: MON, done: true, by: 'phone', at: at(MON, '09') }).changed, false, 'not back yet');
  // a parent says when
  s = tick(f, s, { choreId: 'h_parent' });
  assert.equal(place(f, s, 'h_parent', MON, '23').waiting, true);
  assert.equal(place(f, s, 'h_parent', addDays(MON, 1)), null, 'not back the next day either');
  assert.deepEqual(applyChore(f, s, { choreId: 'h_now', action: 'ready', date: MON, at: at(MON) }), { error: 'bad_action' });
  const r = applyChore(f, s, { choreId: 'h_parent', action: 'ready', date: addDays(MON, 1), today: addDays(MON, 1), at: at(addDays(MON, 1), '07') });
  assert.equal(r.changed, true);
  assert.deepEqual(r.mark, { choreId: 'h_parent', ready: at(addDays(MON, 1), '07') });
  assert.deepEqual(place(f, r.state, 'h_parent', addDays(MON, 1)), { open: true, since: null, late: false, turn: 'm_sam', next: 'm_alex' });
  assert.equal(applyChore(f, r.state, { choreId: 'h_parent', action: 'ready', date: addDays(MON, 1), today: addDays(MON, 1), at: at(addDays(MON, 1), '08') }).changed, false, 'ready already');
  // done again: waits again
  const again = tick(f, r.state, { choreId: 'h_parent', date: addDays(MON, 1), at: at(addDays(MON, 1), '09') });
  assert.equal(place(f, again, 'h_parent', addDays(MON, 1), '10').waiting, true);
});

test('once on a day: from that day until it is done, late after, gone LATE_DAYS later', () => {
  const f = family([{ id: 'h_gift', kind: 'solo', memberId: 'm_sam', title: 'Gift card', repeat: 'once', date: MON, due: '17:00' }]);
  let s = emptyState();
  assert.equal(place(f, s, 'h_gift', addDays(MON, -1)), null);
  assert.equal(place(f, s, 'h_gift', MON).late, false);
  assert.equal(place(f, s, 'h_gift', addDays(MON, 2)).late, true);
  assert.equal(place(f, s, 'h_gift', addDays(MON, LATE_DAYS)).late, true);
  assert.equal(place(f, s, 'h_gift', addDays(MON, LATE_DAYS + 1)), null);
  s = tick(f, s, { choreId: 'h_gift', date: addDays(MON, 2) });
  assert.equal(place(f, s, 'h_gift', addDays(MON, 2)).open, false);
  assert.equal(place(f, s, 'h_gift', addDays(MON, 3)), null, 'done: never again');
});

test('a parent skips: a routine on a day, today\'s chore (the turn moves on); no stars, not counted; unskip undoes it', () => {
  const f = family();
  let s = act(f, emptyState(), { choreId: 'h_bed', action: 'skip' });
  assert.deepEqual(s.completions[MON].h_bed, { memberId: 'm_alex', points: 0, title: 'Make your bed', emoji: '🛏️', by: 'admin', at: at(MON, '09'), skip: true });
  assert.deepEqual(todayProgress(f, s, clock(MON)).m_alex, { done: 0, total: 0 }, 'not counted; the dishwasher is Sam\'s');
  assert.equal(applyToggle(f, s, { choreId: 'h_bed', date: MON, done: false, by: 'phone', at: at(MON) }).changed, false, 'a skip is not unticked');
  // ticking a skipped routine: done after all
  const done = tick(f, s, { choreId: 'h_bed', by: 'phone' });
  assert.equal(done.completions[MON].h_bed.skip, undefined);
  assert.deepEqual(applyChore(f, done, { choreId: 'h_bed', action: 'skip', date: MON, at: at(MON) }), { error: 'done' });
  s = act(f, s, { choreId: 'h_bed', action: 'unskip' });
  assert.equal(s.completions[MON], undefined);
  // today's turn: Sam's is skipped, Alex's is next
  s = act(f, s, { choreId: 'h_dish', action: 'skip' });
  const p = place(f, s, 'h_dish', MON);
  assert.deepEqual([p.open, p.entry.skip, p.turn, p.next], [false, true, 'm_sam', 'm_alex']);
  assert.deepEqual(todayProgress(f, s, clock(MON)).m_sam, { done: 0, total: 0 });
  assert.equal(place(f, s, 'h_dish', addDays(MON, 1)).turn, 'm_alex');
  assert.deepEqual(pointsOf(f, s), { m_alex: 0, m_sam: 0, m_kim: 0 });
  assert.equal(applyChore(f, s, { choreId: 'h_dish', action: 'skip', date: MON, at: at(MON) }).changed, false, 'skipped already');
  // done after all: the skip goes
  const after = tick(f, s, { choreId: 'h_dish', memberId: 'm_alex' });
  assert.deepEqual(Object.values(after.completions[MON]).map((e) => [e.memberId, e.skip]), [['m_alex', undefined]]);
  s = act(f, s, { choreId: 'h_dish', action: 'unskip' });
  assert.equal(place(f, s, 'h_dish', MON).turn, 'm_sam');
  assert.deepEqual(applyChore(f, s, { choreId: 'h_dish', action: 'skip', date: addDays(MON, -1), today: MON, at: at(MON) }), { error: 'not_today' });
  assert.deepEqual(applyChore(f, s, { choreId: 'h_dish', action: 'nap', date: MON, at: at(MON) }), { error: 'bad_action' });
  assert.deepEqual(applyChore(f, s, { choreId: 'h_nope', action: 'skip', date: MON, at: at(MON) }), { error: 'unknown_chore' });
});

test('a parent gives the turn to someone: it holds until it is next done or skipped', () => {
  const f = family();
  assert.deepEqual(applyChore(f, emptyState(), { choreId: 'h_dish', action: 'turn', memberId: 'm_kim', date: MON, at: at(MON) }), { error: 'bad_action' });
  assert.deepEqual(applyChore(f, emptyState(), { choreId: 'h_plants', action: 'turn', memberId: 'm_kim', date: MON, at: at(MON) }), { error: 'bad_action' });
  assert.equal(applyChore(f, emptyState(), { choreId: 'h_dish', action: 'turn', memberId: 'm_sam', date: MON, at: at(MON) }).changed, false, 'Sam\'s already');
  let s = act(f, emptyState(), { choreId: 'h_dish', action: 'turn', memberId: 'm_alex' });
  assert.equal(place(f, s, 'h_dish', MON).turn, 'm_alex');
  assert.equal(place(f, s, 'h_dish', addDays(MON, 2)).turn, 'm_alex', 'until it is done');
  s = tick(f, s, { choreId: 'h_dish', date: addDays(MON, 2), at: at(addDays(MON, 2), '10') });
  assert.equal(place(f, s, 'h_dish', addDays(MON, 2)).turn, 'm_alex');
  assert.equal(place(f, s, 'h_dish', addDays(MON, 3)).turn, 'm_sam', 'then in order from who did it');
  // given while today's is done: the next one
  s = act(f, s, { choreId: 'h_dish', action: 'turn', memberId: 'm_alex', date: addDays(MON, 2), at: at(addDays(MON, 2), '11') });
  assert.equal(place(f, s, 'h_dish', addDays(MON, 2)).next, 'm_alex');
  assert.equal(place(f, s, 'h_dish', addDays(MON, 3)).turn, 'm_alex');
});

test('what a TV, a phone and the admin get: the turn and who is next, when it comes back; the grabs only when there are some', () => {
  const f = family([{ id: 'h_later', kind: 'solo', memberId: 'm_alex', title: 'Feed the cat', repeat: 'done', again: 120 }]);
  const cfg = { family: f };
  const screen = defaultScreenProfile({ id: 's_1', slug: 'kids', name: 'Kids' });
  screen.family = { memberIds: ['m_alex', 'm_sam'], touch: true, showQr: false };
  let s = tick(f, emptyState(), { choreId: 'h_dish' });
  s = tick(f, s, { choreId: 'h_plants', memberId: 'm_kim' });
  s = tick(f, s, { choreId: 'h_later' });
  s = act(f, s, { choreId: 'h_bed', action: 'skip' });
  const tv = displayFamily(cfg, screen, s, { today: MON, hhmm: '09:00', at: at(MON, '09') });
  assert.deepEqual(tv.chores.map((c) => c.id), ['h_later', 'h_dish'], 'the skipped routine is not listed; by member');
  assert.deepEqual(tv.chores.find((c) => c.id === 'h_dish'), { id: 'h_dish', memberId: 'm_sam', title: 'Dishwasher', emoji: '🍽️', slot: 'any', points: 2, done: true, kind: 'turns', next: 'm_alex' });
  assert.deepEqual(tv.chores.find((c) => c.id === 'h_later'), { id: 'h_later', memberId: 'm_alex', title: 'Feed the cat', emoji: '⭐', slot: 'any', points: 1, done: true, kind: 'solo', readyAt: at(MON, '10') });
  assert.equal(tv.refreshAt, at(MON, '10'));
  // Kim is not on this screen: who did it shows, Kim is not offered
  assert.deepEqual(tv.grabs, [{ id: 'h_plants', title: 'Water the plants', emoji: '🪴', slot: 'any', points: 3, memberIds: ['m_alex', 'm_sam'], done: true, doneBy: 'm_kim' }]);
  assert.deepEqual(tv.members.map((m) => [m.id, m.done, m.total]), [['m_alex', 1, 1], ['m_sam', 1, 1]]);
  const phone = phoneFamily(cfg, s, { today: MON, hhmm: '09:00', at: at(MON, '09') });
  assert.equal(phone.grabs.length, 1);
  assert.deepEqual(phone.grabs[0].memberIds, ['m_alex', 'm_sam', 'm_kim']);
  assert.equal(phone.refreshAt, at(MON, '10'));
  const admin = adminFamily(f, s, { today: MON, at: at(MON, '09') });
  assert.deepEqual(admin.chores.h_dish, { open: false, turn: 'm_sam', next: 'm_alex' });
  assert.deepEqual(admin.chores.h_later, { open: false, turn: 'm_alex', next: 'm_alex', readyAt: at(MON, '10') });
  assert.equal(admin.completions.find((c) => c.choreId === 'h_bed').skip, true);
  // privacy 'hide': nothing of it
  const hidden = displayFamily({ family: { ...f, privacy: 'hide' } }, screen, s, { today: MON, private: true });
  assert.equal(hidden.grabs, undefined);
  // no chores at all: the same keys as before #53
  const plain = { family: { ...f, chores: [f.chores[0]] } };
  for (const out of [displayFamily(plain, screen, emptyState(), { today: MON }), phoneFamily(plain, emptyState(), { today: MON })]) {
    assert.equal('grabs' in out, false);
    assert.equal('refreshAt' in out, false);
  }
  assert.equal('chores' in adminFamily(plain.family, emptyState(), { today: MON }), false);
});

test('the state file: second times of a day, skips and marks come back; junk goes; old marks are pruned', () => {
  const raw = {
    rev: 3,
    completions: {
      [MON]: {
        h_a: { memberId: 'm_a', points: 2, title: 'A', emoji: '', by: 'phone', at: at(MON) },
        'h_a:2': { memberId: 'm_b', points: 2, title: 'A', emoji: '', by: 'phone', at: at(MON, '09') },
        'h_a:21': { memberId: 'm_b', points: 2, title: 'A', emoji: '', by: 'phone', at: at(MON, '09') },
        'h_a:1': { memberId: 'm_b', points: 2, title: 'A', emoji: '', by: 'phone', at: at(MON, '09') },
        h_s: { memberId: 'm_a', points: 5, title: 'S', emoji: '', by: 'admin', at: at(MON), skip: true },
      },
    },
    marks: {
      h_a: { ready: at(MON), turn: { memberId: 'm_b', at: at(MON) } },
      h_b: { ready: 'no', turn: { memberId: 'bad id', at: at(MON) } },
      'bad key': { ready: at(MON) },
      h_old: { ready: at('2026-01-01') },
    },
  };
  const s = sanitizeState(raw);
  assert.deepEqual(Object.keys(s.completions[MON]).sort(), ['h_a', 'h_a:2', 'h_s']);
  assert.deepEqual([s.completions[MON].h_s.skip, s.completions[MON].h_s.points], [true, 0], 'a skip earns nothing');
  assert.deepEqual(s.marks, { h_a: { ready: at(MON), turn: { memberId: 'm_b', at: at(MON) } }, h_old: { ready: at('2026-01-01') } });
  assert.deepEqual(Object.keys(pruneState(s, MON).marks), ['h_a']);
  assert.deepEqual(emptyState().marks, {});
});
