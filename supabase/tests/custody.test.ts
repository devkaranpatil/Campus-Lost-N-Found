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
