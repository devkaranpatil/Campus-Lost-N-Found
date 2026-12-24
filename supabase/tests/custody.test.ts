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
