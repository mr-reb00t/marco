// Subtasks on the to-do list (#60): the tree order and depth (core/todoCore.js todoTree, todoNested), the Todoist
// and Google Tasks mapping (parent and order), and the family of a ticked task. Pure: nothing goes out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TODO_DEPTH_MAX, todoAncestors, todoDescendants, todoNested, todoShown, todoTree } from '../core/todoCore.js';
import { todoistTaskItem, todoistTaskItems } from '../core/todoist.js';
import { googleTaskItem, googleTaskItems } from '../core/googleTasks.js';
import { displayTodoItem } from '../core/microsoftGraph.js';

const row = (id, parent, extra = {}) => ({ id, text: id, done: false, ...(parent ? { parent } : {}), ...extra });
const shape = (items) => todoNested(items).map((i) => `${'  '.repeat(i.depth || 0)}${i.id}`);

test('tree: subtasks follow their parent, deeper levels too, top level order kept', () => {
  const items = [row('a'), row('b'), row('a2', 'a'), row('a1', 'a'), row('a1x', 'a1'), row('c'), row('b1', 'b')];
  assert.deepEqual(shape(items), ['a', '  a2', '  a1', '    a1x', 'b', '  b1', 'c']);
  // an order puts the subtasks in theirs (stable for equal ones)
  const ordered = todoTree(items, { orderOf: (i) => ({ a1: 1, a2: 2 })[i.id] }).map((x) => x.item.id);
  assert.deepEqual(ordered, ['a', 'a1', 'a1x', 'a2', 'b', 'b1', 'c']);
  // top level items have no depth key
  assert.equal('depth' in todoNested(items)[0], false);
  assert.equal(todoNested(items)[1].depth, 1);
});

test('tree: a subtask whose parent is missing is a top level item, where it stands', () => {
  assert.deepEqual(shape([row('x', 'gone'), row('a'), row('a1', 'a')]), ['x', 'a', '  a1']);
  // a stale depth on a top level item goes away
  assert.equal(todoNested([{ ...row('x'), depth: 3 }])[0].depth, undefined);
});

test('tree: deeper than the cap still follows its parent, at the cap', () => {
  const chain = [row('d0')];
  for (let i = 1; i <= 7; i++) chain.push(row(`d${i}`, `d${i - 1}`));
  const out = todoNested(chain.slice().reverse());
  assert.deepEqual(out.map((i) => i.id), chain.map((i) => i.id));
  assert.deepEqual(out.map((i) => i.depth || 0), [0, 1, 2, 3, 4, 4, 4, 4]);
  assert.equal(TODO_DEPTH_MAX, 4);
  // a long chain does not run out of stack
  const long = Array.from({ length: 5000 }, (_, i) => row(`n${i}`, i ? `n${i - 1}` : ''));
  assert.equal(todoNested(long).length, 5000);
});

test('tree: loops, self parents, duplicates and junk do not lose or repeat items', () => {
  const out = todoNested([row('a', 'b'), row('b', 'a'), row('s', 's'), null, row('c')]);
  assert.deepEqual(out.map((i) => i.id).sort(), ['a', 'b', 'c', 's']);
  assert.equal(out.find((i) => i.id === 's').depth, undefined);
  assert.deepEqual(todoNested(undefined), []);
});

test('tree after a filter: a subtask the filter keeps without its parent is not indented', () => {
  const items = [row('p'), row('k1', 'p', { important: true }), row('k2', 'p'), row('q', '', { important: true }), row('q1', 'q', { important: true })];
  const shown = todoNested(todoShown(items, { listIds: null, filter: 'important' }, '2026-12-10'));
  assert.deepEqual(shown.map((i) => [i.id, i.depth || 0]), [['k1', 0], ['q', 0], ['q1', 1]]);
  // the due filter too
  const due = [row('p', '', { due: '2026-12-20' }), row('p1', 'p', { due: '2026-12-01' })];
  assert.deepEqual(todoNested(todoShown(due, { filter: 'due' }, '2026-12-10')).map((i) => [i.id, i.depth || 0]), [['p1', 0]]);
});

test('family: the subtasks under a task and the parents above it', () => {
  const items = [row('a'), row('a1', 'a'), row('a1x', 'a1'), row('a2', 'a'), row('b')];
  assert.deepEqual(todoDescendants(items, 'a').sort(), ['a1', 'a1x', 'a2']);
  assert.deepEqual(todoDescendants(items, 'b'), []);
  assert.deepEqual(todoAncestors(items, 'a1x'), ['a1', 'a']);
  assert.deepEqual(todoAncestors([row('a', 'b'), row('b', 'a')], 'a'), ['b']);
});

test('Todoist: parent_id and child_order put subtasks under their parent, in Todoist order', () => {
  assert.deepEqual(todoistTaskItem({ id: 'c1', content: 'Booster Seat', parent_id: 'p1', child_order: 2 }, 'UTC'), {
    taskId: 'c1', text: 'Booster Seat', parentTaskId: 'p1', order: 2,
  });
  assert.equal(todoistTaskItem({ id: 'c1', content: 'x', parent_id: 'c1' }, 'UTC').parentTaskId, undefined);
  assert.equal(todoistTaskItem({ id: 'c1', content: 'x', parent_id: '../evil' }, 'UTC').parentTaskId, undefined);
  assert.equal(todoistTaskItem({ id: 'c1', content: 'x', parent_id: null }, 'UTC').parentTaskId, undefined);
  const items = todoistTaskItems([
    { id: 'sell', content: 'Sell:', child_order: 1 },
    { id: 'seat', content: 'Booster Seat', parent_id: 'sell', child_order: 2 },
    { id: 'bike', content: 'Bike', parent_id: 'sell', child_order: 1, due: { date: '2026-12-09' } },
    { id: 'wheel', content: 'Wheel', parent_id: 'bike', child_order: 1 },
    { id: 'milk', content: 'Milk', due: { date: '2026-12-08' } },
    { id: 'orphan', content: 'Orphan', parent_id: 'closed', child_order: 1 },
  ], 'UTC');
  assert.deepEqual(items.map((i) => i.taskId), ['milk', 'sell', 'bike', 'wheel', 'seat', 'orphan']);
  // the limit keeps parents before their subtasks
  const many = [{ id: 'top', content: 'Top' }, ...Array.from({ length: 120 }, (_, i) => ({ id: `s${i}`, content: `S${i}`, parent_id: 'top', child_order: i }))];
  const kept = todoistTaskItems(many, 'UTC');
  assert.equal(kept.length, 100);
  assert.equal(kept[0].taskId, 'top');
});

test('Google Tasks: parent and position put subtasks under their parent, in the app order', () => {
  assert.deepEqual(googleTaskItem({ id: 'g2', title: 'Sub', parent: 'g1', position: '00000000000000000001' }), {
    taskId: 'g2', text: 'Sub', parentTaskId: 'g1', order: '00000000000000000001',
  });
  const items = googleTaskItems([
    { id: 'g1', title: 'Trip', position: '00000000000000000000' },
    { id: 'g3', title: 'Tickets', parent: 'g1', position: '00000000000000000002' },
    { id: 'g2', title: 'Passports', parent: 'g1', position: '00000000000000000001' },
    { id: 'g4', title: 'Milk', due: '2026-12-08T00:00:00.000Z', position: '00000000000000000003' },
    { id: 'g5', title: 'Done child', parent: 'g1', status: 'completed' },
  ]);
  assert.deepEqual(items.map((i) => i.taskId), ['g4', 'g1', 'g2', 'g3']);
  // Google sends the subtasks of a completed (or cleared) parent as open (needsAction) without their parent; the
  // Tasks app shows them done with it, so they are left out, with theirs
  const open = [
    { id: 'a', title: 'Open parent' },
    { id: 'a1', title: 'Its subtask', parent: 'a' },
    { id: 'b1', title: 'Of a completed parent', parent: 'b-done' },
    { id: 'b1x', title: 'Under that one', parent: 'b1' },
  ];
  assert.deepEqual(googleTaskItems(open).map((i) => i.taskId), ['a', 'a1']);
  // a read cut short (a page left unread): the parent may be there, so they stay, at the top level
  assert.deepEqual(googleTaskItems(open, { complete: false }).map((i) => i.taskId), ['a', 'a1', 'b1', 'b1x']);
});

test('family by date (#60): an overdue subtask brings its undated parent up with it', () => {
  const td = todoistTaskItems([
    { id: 'u', content: 'Undated' },
    { id: 'p', content: 'Parent, no date', child_order: 1 },
    { id: 'p1', content: 'Late subtask', parent_id: 'p', child_order: 2, due: { date: '2026-12-01' } },
    { id: 'p0', content: 'First subtask', parent_id: 'p', child_order: 1 },
    { id: 'd', content: 'Dated', due: { date: '2026-12-05' } },
    { id: 'e', content: 'Earlier', due: { date: '2026-11-30T09:00:00' } },
  ], 'UTC');
  assert.deepEqual(td.map((i) => i.taskId), ['e', 'p', 'p0', 'p1', 'd', 'u']);
  const g = googleTaskItems([
    { id: 'u', title: 'Undated' },
    { id: 'p', title: 'Parent' },
    { id: 'p1', title: 'Late subtask', parent: 'p', due: '2026-12-01T00:00:00.000Z' },
    { id: 'd', title: 'Dated', due: '2026-12-05T00:00:00.000Z' },
  ]);
  assert.deepEqual(g.map((i) => i.taskId), ['p', 'p1', 'd', 'u']);
});

test('display item: the parent opaque id only, well formed', () => {
  const it = { taskId: 'c1', text: 'Seat', parentTaskId: 'p1', order: 2, parent: 'td_abcdefghijklmnopqrstuv' };
  const out = displayTodoItem(it, 'td_zzzzzzzzzzzzzzzzzzzzzz', true, 'tl_x');
  assert.equal(out.parent, 'td_abcdefghijklmnopqrstuv');
  assert.equal('parentTaskId' in out || 'order' in out, false);
  assert.equal(displayTodoItem({ ...it, parent: 'p1' }, 'td_z', true).parent, undefined);
  assert.equal(displayTodoItem({ ...it, parent: 'td_z' }, 'td_z', true).parent, undefined);
});
