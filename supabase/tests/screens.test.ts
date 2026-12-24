/** The reading functions behind the student, guard, admin and principal screens. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, ask, call, logItem, newAxis, refused, signUp, sql, tidy, type Session } from './support.ts';

let guard: Session, admin: Session, principal: Session;
const because = { reason: 'Checked for the test' };

before(async () => {
  [guard, admin, principal] = await Promise.all([signUp('Guard', 'GUARD'), signUp('Admin', 'ADMIN'), signUp('Principal', 'PRINCIPAL')]);
});
after(tidy);

const waitingCase = async (student: Session, fields: Record<string, unknown> = {}) => {
  const on = newAxis();
  const item = await logItem(guard, on, fields);
  const { request_id: id } = await ask(student, on);
  await answer(student, id);
  return { item, id };
};

test('a finder sees their own receipts and nobody else does', async () => {
  const finder = await signUp('Finder');
  const other = await signUp('Other');
  const item = await logItem(guard, null, { finder_email: finder.email.toUpperCase() });
  const mine = await call(finder, 'my_receipts');
  assert.equal(mine.length, 1);
  assert.deepEqual(Object.keys(mine[0]).sort(), ['category', 'code', 'logged_at', 'status']);
  assert.equal(mine[0].code, item.receipt);
  assert.equal(mine[0].status, 'Held');
  assert.deepEqual(await call(other, 'my_receipts'), []);
});

test('an opened case shows its decisions, the student\'s record and whether they handed the item in', async () => {
  const student = await signUp('Student');
  const { id, item } = await waitingCase(student, { finder_email: student.email });
  let opened = await call(admin, 'open_case', { for_request: id });
  assert.deepEqual(opened.decisions, []);
  assert.equal(opened.code_locked, false);
  assert.equal(opened.matches[0].finder_is_student, true);
  assert.deepEqual(opened.student, { requests: 1, rejected: 0, suspended: false });
  await call(admin, 'admin_decide', { for_request: id, action: 'APPROVE', for_item: item.item_id, ...because });
  for (let i = 0; i < 5; i += 1) await call(guard, 'lookup_release', { item_tag: item.tag, pickup_code: 'WRONG1' });
  opened = await call(admin, 'open_case', { for_request: id });
  assert.equal(opened.code_locked, true);
  assert.equal(opened.decisions[0].outcome, 'APPROVED');
  assert.ok(!JSON.stringify(opened).includes((await call(student, 'my_request', { for_request: id })).code), 'staff never see the code');
});

test('staff see which items still wait to be matched', async () => {
  const waiting = await logItem(guard, null);
  const done = await logItem(guard, newAxis());
  const ids = await call(guard, 'items_waiting_for_match');
  assert.ok(ids.includes(waiting.item_id));
  assert.ok(!ids.includes(done.item_id));
  await refused(await signUp('Student'), 'items_waiting_for_match', {}, /can't do this/);
});

test('people lists count requests, not old reports', async () => {
  const student = await signUp('Zubin');
  await waitingCase(student);
  const list = await call(admin, 'list_users', { search: student.email });
  assert.equal(list.users[0].requests, 1);
  assert.equal(list.users[0].rejected_requests, 0);
  const history = await call(admin, 'user_history', { user_id: student.id });
  assert.equal(history.requests.length, 1);
  assert.equal(history.requests[0].state, 'ADMIN_REVIEW');
  for (const who of [guard, student]) {
    await refused(who, 'list_users', {}, /can't do this/);
    await refused(who, 'user_history', { user_id: student.id }, /can't do this/);
  }
});

test('campus heat counts items and requests by place, for reviewers only', async () => {
  const at = { building: 'F', floor: 5 };
  const count = async () => {
    const rows = await call(admin, 'desk_heat', { status_filter: 'ALL', days: 1 });
    return rows.find((r: { building_code: string; floor_level: number; area_id: string | null }) => r.building_code === 'F' && r.floor_level === 5 && !r.area_id)
      ?? { total: 0, lost: 0, found: 0 };
  };
  const was = await count();
  await logItem(guard, null, at);
  const now = await count();
  assert.equal(Number(now.found), Number(was.found) + 1);
  assert.equal(Number(now.total), Number(was.total) + 1);
  for (const who of [guard, await signUp('Student')]) await refused(who, 'desk_heat', {}, /can't do this/);
});

test('insights are for reviewers', async () => {
  const numbers = await call(principal, 'custody_insights', { weeks: 4 });
  assert.equal(numbers.weekly.length, 4);
  assert.ok(numbers.items >= 1);
  assert.deepEqual(Object.keys(numbers.weekly[0]).sort(), ['items', 'requests', 'returned', 'week_start']);
  await refused(guard, 'custody_insights', {}, /can't do this/);
});

test('the principal can trace an item from intake to handover', async () => {
  const student = await signUp('Tara');
  const { id, item } = await waitingCase(student, { finder_name: 'Ravi' });
  await call(admin, 'open_case', { for_request: id });
  await call(admin, 'admin_decide', { for_request: id, action: 'APPROVE', for_item: item.item_id, ...because });
  const { code } = await call(student, 'my_request', { for_request: id });
  assert.equal((await call(guard, 'complete_release', { item_tag: item.tag, pickup_code: code, id_checked: true })).ok, true);

  const trace = await call(principal, 'trace_item', { item_tag: item.tag });
  const actions = trace.events.map((e: { action: string }) => e.action);
  for (const step of ['ITEM_LOGGED', 'SENT_TO_ADMIN', 'DECISION_APPROVED', 'ITEM_RELEASED']) assert.ok(actions.includes(step), `${step} is in the trace`);
  assert.equal(trace.item.collector_name, 'Tara');
  assert.equal(trace.finder.name, 'Ravi');
  assert.equal(trace.requests[0].id, id);
  assert.equal(await call(principal, 'trace_item', { item_tag: 1 }), null);
  for (const who of [guard, admin, student]) await refused(who, 'trace_item', { item_tag: item.tag }, /can't do this/);
});

test('red flags name what they are about', async () => {
  const student = await signUp('Student');
  const { id, item } = await waitingCase(student);
  await call(admin, 'open_case', { for_request: id });
  await call(admin, 'admin_decide', { for_request: id, action: 'APPROVE', for_item: item.item_id, ...because });
  for (let i = 0; i < 5; i += 1) await call(guard, 'lookup_release', { item_tag: item.tag, pickup_code: 'WRONG1' });
  const flags = await call(principal, 'red_flags');
  const flag = flags.find((f: { target_id: string }) => f.target_id === item.item_id);
  assert.equal(flag.kind, 'CODE_LOCKED');
  assert.equal(flag.subject, `Item ${item.tag}: Blue steel bottle`);
  assert.equal(flag.tag, item.tag);

  const busy = await signUp('Meera');
  for (let i = 0; i < 5; i += 1) await ask(busy, newAxis());
  const person = (await call(principal, 'red_flags')).find((f: { target_id: string }) => f.target_id === busy.id);
  assert.equal(person.kind, 'MANY_REQUESTS');
  assert.equal(person.subject, 'Meera');
  assert.equal(person.tag, null);
});

test('staff can read the desk rules; students cannot', async () => {
  const rules = await call(guard, 'desk_settings');
  assert.deepEqual(rules.high_value_categories, (await sql`select value from campus_private.settings where key = 'high_value_categories'`)[0].value);
  assert.equal(rules.disposal_after_days, 60);
  await refused(await signUp('Student'), 'desk_settings', {}, /can't do this/);
});
