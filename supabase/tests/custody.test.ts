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

test('admins suspend students; only the principal suspends staff; suspension stops work at once', async () => {
  const c = await approvedCase();
  await refused(guard, 'set_user_suspension', { user_id: c.student.id, suspend: true, ...because });
  await refused(admin, 'set_user_suspension', { user_id: guard2.id, suspend: true, ...because }, /Only the principal/);
  await call(admin, 'set_user_suspension', { user_id: c.student.id, suspend: true, ...because });
  assert.equal(await itemState(c.item.item_id), 'HELD', 'the reserved item is free again');
  assert.equal(await requestState(c.id), 'WITHDRAWN');
  assert.ok((await submit(c.student, 0)).error);

  await call(principal, 'set_user_suspension', { user_id: guard2.id, suspend: true, ...because });
  await refused(guard2, 'lookup_release', { item_tag: c.item.tag, pickup_code: 'AAAAAA' });
  assert.deepEqual((await guard2.client.from('desk_items').select('id')).data, []);
  await call(principal, 'set_user_suspension', { user_id: guard2.id, suspend: false, ...because });
});

test('a student with an open request cannot be made staff', async () => {
  const c = await reviewCase();
  await refused(principal, 'set_user_role', { user_id: c.student.id, new_role: 'GUARD', ...because }, /open request/);
});

test('students never see what was matched, and guards never see requests or answers', async () => {
  const c = await reviewCase();
  const other = await signUp('Other');
  const mine = await call(c.student, 'my_request', { for_request: c.id });
  assert.equal(mine.state, 'BEING_CHECKED');
  assert.equal(mine.item, null);
  assert.ok(!JSON.stringify(mine).includes(c.item.item_id));
  for (const table of ['desk_items', 'desk_item_details', 'desk_item_photos', 'requests', 'request_matches', 'request_notes', 'decisions', 'audit_events']) {
    assert.deepEqual((await c.student.client.from(table).select('*')).data, [], `students must not read ${table}`);
  }
  assert.ok((await c.student.client.from('request_messages').select('id')).data!.length > 3);
  for (const who of [other, guard]) {
    for (const table of ['requests', 'request_messages', 'request_matches', 'request_codes', 'decisions']) {
      assert.deepEqual((await who.client.from(table).select('*')).data, [], `${who.name} must not read ${table}`);
    }
    assert.equal(await call(who, 'my_request', { for_request: c.id }), null);
    await refused(who, 'open_case', { for_request: c.id });
    await refused(who, 'send_request_message', { for_request: c.id, body: 'hello' });
  }
});

test('a reviewer sees a case only after opening it, and opening is logged', async () => {
  const c = await reviewCase();
  assert.deepEqual((await admin.client.from('request_messages').select('id').eq('request_id', c.id)).data, []);
  await refused(admin, 'admin_decide', { for_request: c.id, action: 'REJECT', for_item: null, ...because }, /Open the case/);
  const opened = await call(admin, 'open_case', { for_request: c.id });
  assert.equal(opened.matches[0].marks, 'Sticker of a rocket');
  assert.ok((await admin.client.from('request_messages').select('id').eq('request_id', c.id)).data!.length > 3);
  const [{ n }] = await sql`select count(*)::int n from campus.audit_events where action = 'CASE_OPENED' and actor_id = ${admin.id} and target_id = ${c.id}`;
  assert.equal(n, 1);
  await call(admin, 'send_request_message', { for_request: c.id, body: 'Which sticker is on it?' });
  await call(c.student, 'send_request_message', { for_request: c.id, body: 'A rocket' });
  await refused(principal, 'send_request_message', { for_request: c.id, body: 'hi' });
  await call(admin, 'add_note', { for_request: c.id, body: 'Sticker matches' });
  await call(admin2, 'open_case', { for_request: c.id });
});

test('ordinary item: admin approves, guard releases with tag, ID and code', async () => {
  const c = await approvedCase();
  assert.match(c.code, /^[A-Z2-9]{6}$/);
  for (const who of [guard, admin, principal]) {
    assert.deepEqual((await who.client.from('request_codes').select('code')).data, [], 'staff never see codes');
  }
  for (const who of [c.student, admin, principal]) await refused(who, 'complete_release', { item_tag: c.item.tag, pickup_code: c.code, id_checked: true });
  const seen = await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: c.code.toLowerCase() });
  assert.equal(seen.roll_number, '21CS042');
  assert.ok(!('description' in seen) && !('request_id' in seen));
  await refused(guard, 'complete_release', { item_tag: c.item.tag, pickup_code: c.code, id_checked: false }, /college ID/);
  assert.equal((await call(guard, 'complete_release', { item_tag: c.item.tag, pickup_code: c.code, id_checked: true })).ok, true);
  assert.equal(await itemState(c.item.item_id), 'RETURNED');
  assert.equal((await call(guard, 'complete_release', { item_tag: c.item.tag, pickup_code: c.code, id_checked: true })).ok, false, 'only once');
  assert.equal((await call(c.student, 'my_request', { for_request: c.id })).state, 'COLLECTED');

  // Leaving keeps the record of who received the item.
  await call(c.student, 'leave_campus');
  const [kept] = await sql`select collector_name, collector_roll from campus.desk_items where id = ${c.item.item_id}`;
  assert.deepEqual({ ...kept }, { collector_name: 'Student', collector_roll: '21CS042' });
  assert.equal(await requestState(c.id), 'COLLECTED');
});

test('high-value item: the principal must approve too, and the device must be unlocked', async () => {
  const c = await reviewCase({ item_category: 'Electronics' });
  assert.equal(await approve(c.id, c.item.item_id), 'PRINCIPAL_REVIEW');
  assert.equal(await itemState(c.item.item_id), 'HELD');
  assert.equal((await call(c.student, 'my_request', { for_request: c.id })).code, null);
  await refused(admin2, 'principal_decide', { for_request: c.id, action: 'APPROVE', for_item: null, ...because });
  await call(principal, 'open_case', { for_request: c.id });
  assert.equal(await call(principal, 'principal_decide', { for_request: c.id, action: 'APPROVE', for_item: null, ...because }), 'APPROVED');
  const { code } = await call(c.student, 'my_request', { for_request: c.id });
  const release = { item_tag: c.item.tag, pickup_code: code, id_checked: true };
  await refused(guard, 'complete_release', release, /unlock/);
  assert.equal((await call(guard, 'complete_release', { ...release, device_unlocked: false, device_note: 'Battery is dead' })).ok, true);
});

test('two students asking for one item goes to the principal', async () => {
  const c = await reviewCase();
  const rival = await signUp('Rival');
  const second = await ask(rival, c.on);
  await answer(rival, second.request_id);
  assert.equal(await approve(c.id, c.item.item_id), 'PRINCIPAL_REVIEW');
  await call(principal, 'open_case', { for_request: c.id });
  await call(principal, 'principal_decide', { for_request: c.id, action: 'APPROVE', for_item: null, ...because });
  await call(admin, 'open_case', { for_request: second.request_id });
  await refused(admin, 'admin_decide', { for_request: second.request_id, action: 'APPROVE', for_item: c.item.item_id, ...because }, /no longer available/);
});

test('two admins deciding at once: one wins', async () => {
  const c = await reviewCase();
  await Promise.all([admin, admin2].map((who) => call(who, 'open_case', { for_request: c.id })));
  const results = await Promise.all([admin, admin2].map((who) =>
    who.client.rpc('admin_decide', { for_request: c.id, action: 'APPROVE', for_item: c.item.item_id, ...because })));
  assert.equal(results.filter((r) => r.error).length, 1);
});

test('one person can never cover two steps, even after a role change', async () => {
  const mover = await signUp('Mover', 'GUARD');
  const on = newAxis();
  const student = await signUp('Student');
  const item = await logItem(mover, on);
  const { request_id: id } = await ask(student, on);
  await answer(student, id);
  await sql`update campus.profiles set role = 'ADMIN' where id = ${mover.id}`;
  await call(mover, 'open_case', { for_request: id });
  await refused(mover, 'admin_decide', { for_request: id, action: 'APPROVE', for_item: item.item_id, ...because }, /You logged this item/);

  const c = await reviewCase();
  await approve(c.id, c.item.item_id, mover);
  const { code } = await call(c.student, 'my_request', { for_request: c.id });
  await sql`update campus.profiles set role = 'GUARD' where id = ${mover.id}`;
  await refused(mover, 'complete_release', { item_tag: c.item.tag, pickup_code: code, id_checked: true }, /You approved/);

  await sql`update campus.profiles set role = 'ADMIN' where id = ${mover.id}`;
  const high = await reviewCase({ valuable: true });
  assert.equal(await approve(high.id, high.item.item_id, mover), 'PRINCIPAL_REVIEW');
  await sql`update campus.profiles set role = 'PRINCIPAL' where id = ${mover.id}`;
  await refused(mover, 'principal_decide', { for_request: high.id, action: 'APPROVE', for_item: null, ...because }, /as an admin/);
});

test('a rejection can be appealed once, to the principal', async () => {
  const c = await reviewCase();
  await call(admin, 'open_case', { for_request: c.id });
  await call(admin, 'admin_decide', { for_request: c.id, action: 'REJECT', for_item: null, reason: 'Answers do not match' });
  const mine = await call(c.student, 'my_request', { for_request: c.id });
  assert.equal(mine.reason, 'Answers do not match');
  assert.equal(mine.can_appeal, true);
  await call(c.student, 'appeal_request', { for_request: c.id, reason: 'I have the bill' });
  await call(principal, 'open_case', { for_request: c.id });
  await call(principal, 'principal_decide', { for_request: c.id, action: 'REJECT', for_item: null, ...because });
  await refused(c.student, 'appeal_request', { for_request: c.id, reason: 'Please again' }, /only once/);
});

test('the principal can send a case back, and revoke an approval before collection', async () => {
  const c = await reviewCase({ valuable: true });
  await approve(c.id, c.item.item_id);
  await call(principal, 'open_case', { for_request: c.id });
  await call(principal, 'principal_decide', { for_request: c.id, action: 'SEND_BACK', for_item: null, ...because });
  assert.equal(await requestState(c.id), 'ADMIN_REVIEW');
  await approve(c.id, c.item.item_id);
  await call(principal, 'principal_decide', { for_request: c.id, action: 'APPROVE', for_item: null, ...because });
  const { code } = await call(c.student, 'my_request', { for_request: c.id });
  await call(principal, 'revoke_approval', { for_request: c.id, ...because });
  assert.equal(await itemState(c.item.item_id), 'HELD');
  assert.equal((await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: code })).ok, false);
});

test('a student can withdraw, which frees the item', async () => {
  const c = await approvedCase();
  await call(c.student, 'withdraw_request', { for_request: c.id });
  assert.equal(await itemState(c.item.item_id), 'HELD');
  await refused(c.student, 'withdraw_request', { for_request: c.id }, /already closed/);
});

test('two guards releasing the same item at once: one handover', async () => {
  const c = await approvedCase();
  const release = { item_tag: c.item.tag, pickup_code: c.code, id_checked: true };
  const results = await Promise.all([guard, guard2].map((who) => who.client.rpc('complete_release', release)));
  assert.equal(results.filter((r) => r.data?.ok).length, 1);
  const [{ n }] = await sql`select count(*)::int n from campus.audit_events where action = 'ITEM_RELEASED' and target_id = ${c.item.item_id}`;
  assert.equal(n, 1);
});

test('empty decisions and reasons change nothing', async () => {
  const c = await reviewCase();
  await call(admin, 'open_case', { for_request: c.id });
  for (const args of [
    { action: null, for_item: c.item.item_id, ...because }, { action: 'approve', for_item: c.item.item_id, ...because },
    { action: 'APPROVE', for_item: null, ...because }, { action: 'APPROVE', for_item: c.item.item_id, reason: null },
    { action: 'REJECT', for_item: null, reason: '     ' },
  ]) await refused(admin, 'admin_decide', { for_request: c.id, ...args });
  assert.equal(await requestState(c.id), 'ADMIN_REVIEW');
});

test('five wrong codes lock the pickup until an admin issues a new code', async () => {
  const c = await approvedCase();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: 'WRONG1' })).ok, false);
  }
  assert.match((await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: c.code })).message, /Locked/);
  assert.equal((await call(c.student, 'my_request', { for_request: c.id })).code_locked, true);
  await refused(guard, 'reissue_code', { for_request: c.id, ...because });
  await call(admin, 'reissue_code', { for_request: c.id, ...because });
  const { code } = await call(c.student, 'my_request', { for_request: c.id });
  assert.notEqual(code, c.code);
  assert.equal((await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: code })).ok, true);
  assert.ok((await call(principal, 'red_flags')).some((f: { kind: string; target_id: string }) => f.kind === 'CODE_LOCKED' && f.target_id === c.item.item_id));
});

test('deadlines free the item and close old requests', async () => {
  const c = await approvedCase();
  await refused(c.student, 'leave_campus', {}, /approved item/);
  await sql`update campus.requests set collect_by = now() - interval '1 minute' where id = ${c.id}`;
  assert.equal((await call(guard, 'lookup_release', { item_tag: c.item.tag, pickup_code: c.code })).ok, false);
  const waiting = await ask(await signUp('Student'), newAxis());
  await sql`update campus.requests set watch_until = now() - interval '1 minute' where id = ${waiting.request_id}`;
  await sql`select campus_private.run_custody_sweep()`;
  assert.deepEqual([await requestState(c.id), await itemState(c.item.item_id), await requestState(waiting.request_id)], ['EXPIRED', 'HELD', 'EXPIRED']);
});

test('a stock count finds a missing item and puts its approval on hold', async () => {
  const c = await approvedCase();
  await refused(guard, 'start_stock_count', {});
  const count = await call(admin, 'start_stock_count');
  await refused(admin2, 'start_stock_count', {}, /already open/);
  await refused(admin, 'finish_stock_count', { for_count: count }, /Mark every item/);
  await sql`update campus.stock_count_lines set present = true where count_id = ${count}`;
  await call(admin, 'mark_counted', { for_count: count, for_item: c.item.item_id, is_present: false });
  assert.deepEqual(await call(admin, 'finish_stock_count', { for_count: count }), { missing: 1 });
  assert.deepEqual([await itemState(c.item.item_id), await requestState(c.id)], ['MISSING', 'PRINCIPAL_REVIEW']);
  assert.ok((await call(principal, 'red_flags')).some((f: { target_id: string }) => f.target_id === c.item.item_id));
  await refused(admin, 'restore_item', { for_item: c.item.item_id, ...because });
  await call(principal, 'restore_item', { for_item: c.item.item_id, ...because });
});

test('disposal needs 60 days, no open request, an admin and the principal', async () => {
  const c = await reviewCase();
  const args = { for_item: c.item.item_id, outcome: 'DONATED', recipient: 'City shelter', ...because };
  await refused(admin, 'propose_disposal', args, /60 days/);
  await sql`update campus.desk_items set received_at = now() - interval '61 days' where id = ${c.item.item_id}`;
  await refused(admin, 'propose_disposal', args, /still open/);
  await call(c.student, 'withdraw_request', { for_request: c.id });
  await refused(guard, 'propose_disposal', args);
  const proposal = await call(admin, 'propose_disposal', args);
  await refused(admin, 'decide_disposal', { for_disposal: proposal, approve: true, ...because });
  await call(principal, 'decide_disposal', { for_disposal: proposal, approve: true, ...because });
  assert.equal(await itemState(c.item.item_id), 'DISPOSED');
});

test('only the principal edits the high-value list', async () => {
  await refused(admin, 'set_high_value_categories', { categories: [], ...because });
  await refused(principal, 'set_high_value_categories', { categories: ['Spaceships'], ...because }, /Unknown/);
  await call(principal, 'set_high_value_categories', { categories: ['Electronics', 'Wallets', 'Keys'], ...because });
  assert.equal((await logItem(guard, null, { item_category: 'Keys' })).high_value, true);
  await call(principal, 'set_high_value_categories', { categories: ['Electronics', 'Wallets'], ...because });
});

test('new private functions stay private', async () => {
  const open = await sql`
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus_private' and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname = any(${['record_event', 'event_hash', 'approve_request', 'close_request', 'add_decision', 'check_release',
        'releasable_item', 'send_to_principal', 'start_questions', 'random_code', 'notify_role', 'close_requests_of', 'run_custody_sweep']})`;
  assert.deepEqual([...open], []);
});
