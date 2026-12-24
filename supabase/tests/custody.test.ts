/** The college-run custody rules, attacked through the API as each role. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, answer, ask, call, logItem, newAxis, refused, service, signUp, sql, submit, tidy, today, vector, type Session } from './support.ts';

let guard: Session, guard2: Session, admin: Session, admin2: Session, principal: Session;
const because = { reason: 'Checked for the test' };

before(async () => {
  [guard, guard2, admin, admin2, principal] = await Promise.all([
    signUp('Guard', 'GUARD'), signUp('Gopal', 'GUARD'), signUp('Admin', 'ADMIN'), signUp('Asha', 'ADMIN'), signUp('Principal', 'PRINCIPAL'),
  ]);
});
after(tidy);

/** A student whose request matches a fresh item and is waiting for an admin. */
const reviewCase = async (fields: Record<string, unknown> = {}) => {
  const on = newAxis();
  const student = await signUp('Student');
  const item = await logItem(guard, on, fields);
  const { request_id: id, state } = await ask(student, on);
  assert.equal(state, 'QUESTIONS');
  await answer(student, id);
  return { on, student, item, id };
};
const approve = async (id: string, item: string, who = admin) => {
  await call(who, 'open_case', { for_request: id });
  return call(who, 'admin_decide', { for_request: id, action: 'APPROVE', for_item: item, ...because });
};
const approvedCase = async () => {
  const c = await reviewCase();
  assert.equal(await approve(c.id, c.item.item_id), 'APPROVED');
  const mine = await call(c.student, 'my_request', { for_request: c.id });
  return { ...c, code: mine.code as string };
};
const itemState = async (id: string) => (await sql`select state from campus.desk_items where id = ${id}`)[0].state;
const requestState = async (id: string) => (await sql`select state from campus.requests where id = ${id}`)[0].state;

test('only the principal changes roles, never their own, and always with a reason', async () => {
  const person = await signUp('Person');
  for (const who of [person, guard, admin]) await refused(who, 'set_user_role', { user_id: person.id, new_role: 'GUARD', ...because }, /can't do this/);
  await refused(principal, 'set_user_role', { user_id: principal.id, new_role: 'STUDENT', ...because }, /own role/);
  await refused(principal, 'set_user_role', { user_id: person.id, new_role: 'GUARD', reason: ' ' }, /reason/);
  await call(principal, 'set_user_role', { user_id: person.id, new_role: 'GUARD', ...because });
  assert.ok((await person.client.from('profiles').update({ role: 'PRINCIPAL' }).eq('id', person.id)).error);
  await refused(person, 'leave_campus', {}, /Staff accounts/);
});

test('two principals cannot remove each other at the same moment', async () => {
  const a = await signUp('Pa', 'PRINCIPAL');
  const b = await signUp('Pb', 'PRINCIPAL');
  const results = await Promise.all([
    a.client.rpc('set_user_role', { user_id: b.id, new_role: 'STUDENT', ...because }),
    b.client.rpc('set_user_role', { user_id: a.id, new_role: 'STUDENT', ...because }),
  ]);
  assert.equal(results.filter((r) => r.error).length, 1);
  await sql`update campus.profiles set role = 'STUDENT' where id in (${a.id}, ${b.id})`;
});

test('only guards log items; photos and a real place are required', async () => {
  const student = await signUp('Student');
  const args = { item_title: 'Red scarf', item_description: 'Long red woollen scarf', item_category: 'Clothing', building: 'A2', floor: 1 };
  for (const who of [student, admin, principal]) {
    await refused(who, 'log_desk_item', { ...args, photo_paths: [`${who.id}/a.jpg`] }, /can't do this/);
  }
  await refused(guard, 'log_desk_item', { ...args, photo_paths: [] }, /photos/);
  await refused(guard, 'log_desk_item', { ...args, photo_paths: [`${guard2.id}/a.jpg`] }, /own account/);
  await refused(guard, 'log_desk_item', { ...args, floor: 9, photo_paths: [`${guard.id}/a.jpg`] }, /floor/);
  assert.equal((await logItem(guard, null, { item_category: 'Electronics' })).high_value, true);
  assert.equal((await logItem(guard, null)).high_value, false);
});

test('nobody writes to custody tables directly, not even staff', async () => {
  const { item_id } = await logItem(guard, null);
  for (const who of [guard, admin, principal]) {
    assert.ok((await who.client.from('desk_items').update({ state: 'RETURNED' }).eq('id', item_id)).error);
    assert.ok((await who.client.from('desk_items').delete().eq('id', item_id)).error);
    for (const table of ['desk_item_details', 'finder_receipts', 'requests', 'request_matches', 'request_messages', 'decisions', 'request_codes', 'audit_events', 'disposals']) {
      assert.ok((await who.client.from(table).insert({})).error, `${table} must refuse inserts`);
    }
  }
});

test('finders get a receipt anyone can check, which gives nothing away', async () => {
  const finder = await signUp('Finder');
  const item = await logItem(guard, null, { finder_email: finder.email.toUpperCase(), finder_name: 'Finder' });
  assert.equal(item.finder_linked, true);
  const { data } = await finder.client.from('finder_receipts').select('code');
  assert.deepEqual(data, [{ code: item.receipt }]);
  const seen = await call({ client: anon }, 'check_receipt', { receipt: item.receipt.toLowerCase() });
  assert.deepEqual(Object.keys(seen).sort(), ['category', 'logged_at', 'status']);
  assert.equal(await call({ client: anon }, 'check_receipt', { receipt: 'NOPE2345' }), null);
  assert.deepEqual((await guard.client.from('finder_receipts').select('code')).data, [], 'guards cannot list finders');
});

test('each role reads its part of the log', async () => {
  const roles = async (who: Session) => new Set((await who.client.from('audit_events').select('actor_role')).data!.map((e) => e.actor_role));
  assert.deepEqual(await roles(guard), new Set(['GUARD']));
  assert.ok(!(await roles(admin)).has('PRINCIPAL'));
  assert.ok((await roles(principal)).has('PRINCIPAL'));
  const { data } = await admin.client.from('audit_events').select('id').eq('actor_id', admin2.id);
  assert.deepEqual(data, [], 'admins cannot read other admins');
});

test('the log cannot be changed, and tampering shows', async () => {
  await Promise.all(Array.from({ length: 8 }, () => logItem(guard, null)));
  await refused(admin, 'verify_log', {});
  assert.equal((await call(principal, 'verify_log')).ok, true);
  await assert.rejects(sql`update campus.audit_events set reason = 'x' where id = 1`, /can't be changed/);
  await assert.rejects(sql`delete from campus.audit_events where id = 1`, /can't be changed/);
  await assert.rejects(sql`truncate campus.audit_events`, /can't be changed/);
  assert.ok((await service.from('audit_events').delete().eq('id', 1)).error);

  await sql.begin(async (tx) => {
    await tx`alter table campus.audit_events disable trigger audit_events_no_change`;
    await tx`update campus.audit_events set actor_name = 'Someone else' where id = 3`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: principal.id })}, true)`;
    const [{ result }] = await tx`select campus.verify_log() as result`;
    assert.deepEqual([result.ok, result.broken_at], [false, 3]);
    throw new Error('undo');
  }).catch((error) => assert.equal(error.message, 'undo'));
});

test('a guard asks for a correction, an admin decides, and high value never drops', async () => {
  const { item_id } = await logItem(guard, newAxis(), { item_category: 'Electronics', item_title: 'Black phone' });
  await refused(guard, 'ask_correction', { for_item: item_id, changes: { state: 'RETURNED' }, ...because }, /what to correct/);
  const fix = await call(guard, 'ask_correction', { for_item: item_id, changes: { title: 'Black calculator', category: 'Other' }, ...because });
  await refused(guard, 'decide_correction', { correction: fix, approve: true, ...because });
  await call(admin, 'decide_correction', { correction: fix, approve: true, ...because });
  const [item] = await sql`select title, category, high_value from campus.desk_items where id = ${item_id}`;
  assert.deepEqual({ ...item }, { title: 'Black calculator', category: 'Other', high_value: true });
  const [event] = await sql`select old_values, new_values from campus.audit_events where target_id = ${item_id} and action = 'CORRECTION_APPROVED'`;
  assert.deepEqual(event.old_values, { title: 'Black phone', category: 'Electronics' });
  // Oldest first, so other waiting items can't push it off the list.
  await sql`update campus.desk_items set received_at = '2000-01-01' where id = ${item_id}`;
  const waiting = (await service.rpc('service_items_to_embed', { most: 20 })).data as { id: string }[];
  assert.ok(waiting.some((row) => row.id === item_id), 'the corrected item is matched again');

  const bad = await call(guard, 'ask_correction', { for_item: item_id, changes: { title: 'x' }, ...because });
  await refused(admin, 'decide_correction', { correction: bad, approve: true, ...because });
  await call(admin, 'decide_correction', { correction: bad, approve: false, ...because });
  await refused(admin, 'set_high_value', { for_item: item_id, valuable: false, ...because });
  await call(principal, 'set_high_value', { for_item: item_id, valuable: false, ...because });
});

test('no match closes by itself and tells no staff; a later item reopens it', async () => {
  const on = newAxis();
  const student = await signUp('Student');
  const { request_id: id, state } = await ask(student, on);
  assert.equal(state, 'NOT_AT_DESK');
  const queue = await call(admin, 'review_queue');
  assert.ok(!queue.some((row: { id: string }) => row.id === id));
  await logItem(guard, newAxis());
  assert.equal(await requestState(id), 'NOT_AT_DESK', 'a different item does not reopen it');
  await logItem(guard, on);
  assert.equal(await requestState(id), 'QUESTIONS');
  const { data: alerts } = await student.client.from('notifications').select('type');
  assert.deepEqual(alerts, [{ type: 'REQUEST_UPDATE' }]);
});

test('an item handed in before the loss cannot match; a different category needs a closer match', async () => {
  const on = newAxis();
  const student = await signUp('Student');
  const { item_id } = await logItem(guard, on);
  await sql`update campus.desk_items set received_at = now() - interval '3 days' where id = ${item_id}`;
  assert.equal((await ask(student, on)).state, 'NOT_AT_DESK');
  const earlier = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
  assert.equal((await ask(student, on, { lost_on: earlier, category: 'Bags' })).state, 'QUESTIONS');
});

test('request limits, dates and staff accounts', async () => {
  const student = await signUp('Student');
  const tomorrow = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  assert.match((await submit(student, 1, { lost_on: tomorrow })).error!.message, /day you lost it/);
  assert.ok((await submit(student, 1, { roll_number: '' })).error);
  for (let i = 0; i < 5; i += 1) await ask(student, newAxis());
  assert.match((await submit(student, 1)).error!.message, /this week/);
  assert.ok((await submit(guard, 1)).error, 'staff cannot send requests');
  await refused(student, 'service_submit_request', { student: student.id, details: {}, vec: vector(1) });
});

test('an admin can link a missed item by hand', async () => {
  const student = await signUp('Student');
  const { request_id: id } = await ask(student, newAxis());
  const { item_id } = await logItem(guard, newAxis());
  assert.ok((await call(admin, 'review_queue', { show_closed: true })).some((row: { id: string }) => row.id === id));
  await call(admin, 'open_case', { for_request: id });
  await call(admin, 'link_item', { for_request: id, for_item: item_id, ...because });
  assert.equal(await requestState(id), 'QUESTIONS');
});

test('blank and oversized chat messages are refused without skipping a question', async () => {
  const on = newAxis();
  const student = await signUp('Student');
  await logItem(guard, on);
  const { request_id: id } = await ask(student, on);
  for (const body of ['   ', null, 'x'.repeat(1001)]) await refused(student, 'send_request_message', { for_request: id, body });
  await call(student, 'send_request_message', { for_request: id, body: 'निळी बाटली 🚀' });
  const [{ question_step }] = await sql`select question_step from campus.requests where id = ${id}`;
  assert.equal(question_step, 2);
});

test('an item handed in just after midnight in India matches a loss that day', async () => {
  const on = newAxis();
  const student = await signUp('Student');
  const { item_id } = await logItem(guard, on);
  await sql`update campus.desk_items set received_at = (${today}::date + time '00:30') at time zone 'Asia/Kolkata' where id = ${item_id}`;
  assert.equal((await ask(student, on)).state, 'QUESTIONS');
});
