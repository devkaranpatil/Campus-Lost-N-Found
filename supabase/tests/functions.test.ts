/**
 * The Edge Functions with the real matching model. Needs `npm run functions:serve`
 * (or the stack's own edge runtime) running.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { call, callFunction, logItem, signUp, sql, tidy, today, type Session } from './support.ts';

let guard: Session;
before(async () => { guard = await signUp('Guard', 'GUARD'); });
after(tidy);

const lost = (fields: Record<string, unknown> = {}) => ({
  title: 'Lost my AirPods', category: 'Electronics', description: 'Apple AirPods Pro in their white case, left after lunch',
  building_code: 'CANTEEN', floor_level: 0, area_id: null, lost_on: today, roll_number: '21CS042', contact_number: '9000000000', ...fields,
});
const earbuds = {
  item_title: 'White earbuds charging case', item_category: 'Electronics', building: 'CANTEEN', floor: 0,
  item_description: 'Small white wireless earphone case found on a canteen table',
};

test('a request in different words matches an item that was never embedded', async () => {
  const student = await signUp('Asha');
  const item = await logItem(guard, null, earbuds);
  const sent = await callFunction('submit-request', lost(), student);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.state, 'QUESTIONS');
  assert.deepEqual(Object.keys(sent.data).sort(), ['request_id', 'state'], 'nothing about the item is returned');
  const [match] = await sql`select item_id from campus.request_matches where request_id = ${sent.data.request_id} and item_id = ${item.item_id}`;
  assert.ok(match);
});

test('a long queue of unread items, as after the switchover, never breaks a request', async () => {
  const student = await signUp('Queue');
  const long = 'Found on a bench near the entrance, clean, with a small scratch along one side and a faded label. '.repeat(9).slice(0, 900);
  for (let i = 0; i < 12; i += 1) await logItem(guard, null, { item_title: `Queue umbrella ${i}`, item_description: long, item_category: 'Accessories' });
  const sent = await callFunction('submit-request', lost(), student);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  // Staff screens keep asking until nothing is left.
  let more = true;
  for (let round = 0; more && round < 15; round += 1) {
    const read = await callFunction('embed-item', {}, guard);
    assert.equal(read.status, 200, JSON.stringify(read.data));
    more = read.data.more;
  }
  assert.equal(more, false);
  assert.deepEqual(await call(guard, 'items_waiting_for_match'), []);
});

test('an unrelated request closes by itself, then reopens when the item arrives', async () => {
  const student = await signUp('Ben');
  const sent = await callFunction('submit-request', lost({
    title: 'Lost Casio calculator', description: 'Scientific calculator with a cracked screen, model fx-991', building_code: 'A3', floor_level: 2,
  }), student);
  assert.equal(sent.data.state, 'NOT_AT_DESK');
  await logItem(guard, null, {
    item_title: 'Casio scientific calculator', item_description: 'Casio fx-991 calculator, the screen is cracked', item_category: 'Electronics', building: 'A3', floor: 2,
  });
  const embedded = await callFunction('embed-item', {}, guard);
  assert.equal(embedded.status, 200);
  assert.ok(embedded.data.reopened >= 1);
  assert.equal((await call(student, 'my_request', { for_request: sent.data.request_id })).state, 'QUESTIONS');
});

test('only students can submit, and mistakes come back as clear messages', async () => {
  const student = await signUp('Cara');
  assert.equal((await callFunction('submit-request', lost())).status, 401);
  const asGuard = await callFunction('submit-request', lost(), guard);
  assert.equal(asGuard.status, 403);
  assert.match(asGuard.data.error, /student accounts/);
  const future = await callFunction('submit-request', lost({ lost_on: '2999-01-01' }), student);
  assert.equal(future.status, 400);
  assert.match(future.data.error, /day you lost it/);
  for (const bad of [{ title: '' }, { description: 'short' }, { category: 'Cars' }, { roll_number: ' ' }, { lost_on: 'soon' }, { area_id: 'x' }, { floor_level: 'two' }]) {
    const res = await callFunction('submit-request', lost(bad), student);
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.doesNotMatch(res.data.error, /constraint|syntax|relation/);
  }
  assert.deepEqual(await call(student, 'my_requests'), []);
});

test('only staff can process desk items', async () => {
  const student = await signUp('Dev');
  assert.equal((await callFunction('embed-item', {})).status, 401);
  assert.equal((await callFunction('embed-item', {}, student)).status, 403);
});

test('the chat helper fills in the form for students and never mentions items', async () => {
  const student = await signUp('Esha');
  await logItem(guard, null, earbuds);
  assert.equal((await callFunction('assistant', { text: 'I lost my phone' })).status, 401);
  assert.equal((await callFunction('assistant', { text: 'I lost my phone' }, guard)).status, 403);
  const chat = await callFunction('assistant', { text: 'I lost my apple airpods near the canteen yesterday' }, student);
  assert.equal(chat.status, 200);
  assert.deepEqual(Object.keys(chat.data).sort(), ['draft', 'missing', 'reply']);
  assert.equal(chat.data.draft.category, 'Electronics');
  assert.deepEqual(chat.data.missing, ['level']);
  const finder = await callFunction('assistant', { text: 'I found a phone in the canteen' }, student);
  assert.match(finder.data.reply, /guard desk/);
});
