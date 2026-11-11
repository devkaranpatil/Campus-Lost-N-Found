/**
 * Database rules, tested through the real local Supabase stack the way the
 * app uses it: real users, the publishable key, RLS in force.
 *
 *   npm run db:start   (once)
 *   npm run test:db
 *
 * Everything created here is deleted at the end; it never touches the cloud.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { PLACES, PLACE_ALIASES } from '../functions/_shared/assistantParser.ts';

const env = Object.fromEntries(
  execSync('npx supabase status -o env', { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => [match[1], match[2]])
);
const API_URL = env.API_URL;
const PUBLIC_KEY = env.PUBLISHABLE_KEY || env.ANON_KEY;
const SECRET_KEY = env.SECRET_KEY || env.SERVICE_ROLE_KEY;
assert.ok(API_URL?.includes('127.0.0.1'), 'Refusing to run: tests only run against the local stack');

const sql = postgres(env.DB_URL, { max: 2 });
const admin = createClient(API_URL, SECRET_KEY, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const emailFor = (name: string) => `${name.toLowerCase()}-${run}@campus.test`;
const createdUsers: string[] = [];

type Session = { client: SupabaseClient; id: string; email: string };

const newClient = () =>
  createClient(API_URL, PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: 'campus' } });

/** A confirmed campus user signed in with a client acting as them. */
const signUp = async (name: string, { campus = true } = {}): Promise<Session> => {
  const email = emailFor(name);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'password123',
    email_confirm: true,
    user_metadata: campus ? { app: 'campus', name } : { name },
  });
  assert.ifError(error);
  createdUsers.push(data.user!.id);
  const client = newClient();
  const signIn = await client.auth.signInWithPassword({ email, password: 'password123' });
  assert.ifError(signIn.error);
  return { client, id: data.user!.id, email };
};

const anon = newClient();
const today = new Date().toISOString().slice(0, 10);

const report = async (who: Session, fields: Record<string, unknown> = {}) => {
  const { data, error } = await who.client
    .from('items')
    .insert({
      type: 'FOUND',
      title: 'Blue water bottle',
      description: 'Steel bottle with a sticker on it',
      category: 'Accessories',
      building_code: 'A2',
      floor_level: 1,
      item_date: today,
      contact_info: 'Library desk',
      ...fields,
    })
    .select()
    .single();
  assert.ifError(error);
  return data as { id: string; title: string; status: string; reporter_name: string; location: string };
};

const claim = (who: Session, itemId: string, fields: Record<string, unknown> = {}) =>
  who.client.from('claims').insert({ item_id: itemId, student_name: 'Claimant', contact_number: '12345', ...fields }).select().single();

let finder: Session;
let owner: Session;
let other: Session;
let guard: Session;

before(async () => {
  finder = await signUp('Finder');
  owner = await signUp('Owner');
  other = await signUp('Other');
  guard = await signUp('Guard');
  await sql`update campus.profiles set role = 'ADMIN' where id = ${guard.id}`;
});

after(async () => {
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  await sql`delete from campus.areas where name like ${`%${run}%`}`;
  await sql`update campus_private.settings set value = '[]' where key = 'allowed_email_domains'`;
  await sql.end();
});

// --- accounts ----------------------------------------------------------------

test('campus sign-ups get a profile; other apps sharing the project do not', async () => {
  const { data: mine } = await finder.client.from('profiles').select('name, role').eq('id', finder.id).single();
  assert.deepEqual(mine, { name: 'Finder', role: 'USER' });

  const voter = await signUp('Voter', { campus: false });
  const { data: none } = await voter.client.from('profiles').select('id').eq('id', voter.id);
  assert.deepEqual(none, []);
  // ...and a non-member can't report until they join.
  const blocked = await voter.client.from('items').insert({
    type: 'LOST', title: 'Voter wallet', description: 'A brown leather wallet', category: 'Wallets',
    building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'x',
  });
  assert.ok(blocked.error);

  // Joining works, but only as a student with their own email.
  const asGuard = await voter.client.from('profiles').insert({ id: voter.id, name: 'Voter', email: voter.email, role: 'ADMIN' });
  assert.ok(asGuard.error);
  const joined = await voter.client.from('profiles').insert({ id: voter.id, name: 'Voter', email: voter.email });
  assert.ifError(joined.error);
});

test('users can read only their own profile; role and suspension are not self-editable', async () => {
  const { data } = await finder.client.from('profiles').select('id');
  assert.deepEqual(data, [{ id: finder.id }]);
  const promote = await finder.client.from('profiles').update({ role: 'ADMIN' }).eq('id', finder.id);
  assert.ok(promote.error);
  const rename = await finder.client.from('profiles').update({ name: 'Finder Patil' }).eq('id', finder.id).select('name').single();
  assert.equal(rename.data?.name, 'Finder Patil');
  await finder.client.from('profiles').update({ name: 'Finder' }).eq('id', finder.id);
});

// --- reports -------------------------------------------------------------------

test('anyone reads reports; members create them; status is server-controlled', async () => {
  const item = await report(finder);
  assert.equal(item.status, 'OPEN');
  assert.equal(item.reporter_name, 'Finder');

  const { data: publicRead } = await anon.from('items').select('id').eq('id', item.id);
  assert.equal(publicRead?.length, 1);
  assert.ok((await anon.from('items').insert({ type: 'LOST', title: 'x' })).error);

  const sneaky = await finder.client.from('items').insert({
    type: 'FOUND', title: 'Sneaky status', description: 'Trying to skip claim review', category: 'Keys',
    building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'x', status: 'RETURNED',
  });
  assert.ok(sneaky.error, 'status column must not be insertable');
  assert.ok((await finder.client.from('items').update({ status: 'CLAIMED' }).eq('id', item.id)).error);

  const othersEdit = await other.client.from('items').update({ title: 'Hijacked title' }).eq('id', item.id).select();
  assert.deepEqual(othersEdit.data, []);
  const ownEdit = await finder.client.from('items').update({ title: 'Blue steel bottle' }).eq('id', item.id).select('title').single();
  assert.equal(ownEdit.data?.title, 'Blue steel bottle');
});

test('the ownership answer is private to the finder and guards', async () => {
  const item = await report(finder, { title: 'Black umbrella', verification_question: 'What is on the handle?' });
  assert.ifError((await finder.client.from('item_secrets').insert({ item_id: item.id, verification_secret: 'A duck' })).error);
  const { data: others } = await other.client.from('item_secrets').select('*').eq('item_id', item.id);
  assert.deepEqual(others, []);
  const { data: guards } = await guard.client.from('item_secrets').select('verification_secret').eq('item_id', item.id);
  assert.deepEqual(guards, [{ verification_secret: 'A duck' }]);

  const unanswered = await claim(owner, item.id);
  assert.match(unanswered.error?.message ?? '', /What is on the handle/);
  assert.ifError((await claim(owner, item.id, { verification_answer: 'a duck' })).error);
});

// --- claims and handover ----------------------------------------------------------

test('claim rules: own reports, duplicates, visibility', async () => {
  const item = await report(finder, { title: 'Red pencil case', category: 'Stationery' });
  assert.match((await claim(finder, item.id)).error?.message ?? '', /cannot claim your own/);
  assert.ifError((await claim(owner, item.id)).error);
  assert.match((await claim(owner, item.id)).error?.message ?? '', /already have a pending claim/);

  const reporterView = await finder.client.from('claims').select('student_name').eq('item_id', item.id);
  assert.equal(reporterView.data?.length, 1);
  const strangerView = await other.client.from('claims').select('id').eq('item_id', item.id);
  assert.deepEqual(strangerView.data, []);

  const { data: alerts } = await finder.client.from('notifications').select('type, link').eq('item_id', item.id);
  assert.deepEqual(alerts, [{ type: 'CLAIM_RECEIVED', link: `/items/${item.id}/manage` }]);
});

test('students can have only a few pending claims at once', async () => {
  await sql`update campus_private.settings set value = '2' where key = 'max_pending_claims'`;
  try {
    const hank = await signUp('Hank');
    const ids = [];
    for (const title of ['Limit pen one', 'Limit pen two', 'Limit pen three']) ids.push((await report(finder, { title })).id);
    assert.ifError((await claim(hank, ids[0])).error);
    assert.ifError((await claim(hank, ids[1])).error);
    assert.match((await claim(hank, ids[2])).error?.message ?? '', /at most 2 pending claims/);
  } finally {
    await sql`update campus_private.settings set value = '3' where key = 'max_pending_claims'`;
  }
});

test('accepting is atomic, and the pickup code is private to the claimant', async () => {
  const item = await report(finder, { title: 'Silver house keys', category: 'Keys' });
  const first = await claim(owner, item.id);
  const second = await claim(other, item.id);

  const results = await Promise.all([
    finder.client.rpc('accept_claim', { claim_id: first.data!.id }),
    finder.client.rpc('accept_claim', { claim_id: second.data!.id }),
  ]);
  assert.equal(results.filter((result) => !result.error).length, 1, 'exactly one accept wins');

  const winner = results[0].error ? other : owner;
  const loser = results[0].error ? owner : other;
  const { data: code } = await winner.client.from('claim_codes').select('pickup_code').single();
  assert.match(code!.pickup_code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.deepEqual((await finder.client.from('claim_codes').select('*')).data, []);
  assert.deepEqual((await loser.client.from('claim_codes').select('*')).data, []);

  const { data: loserAlerts } = await loser.client.from('notifications').select('type').eq('item_id', item.id);
  assert.deepEqual(loserAlerts?.map((alert) => alert.type), ['CLAIM_REJECTED']);
  assert.ok((await other.client.rpc('accept_claim', { claim_id: first.data!.id })).error);
});

test('handover needs the right code; guards can complete it at the desk', async () => {
  const item = await report(finder, { title: 'Grey hoodie', category: 'Clothing' });
  const pending = await claim(owner, item.id, { student_name: 'Owner Name' });
  assert.ifError((await finder.client.rpc('accept_claim', { claim_id: pending.data!.id })).error);
  const { data: code } = await owner.client.from('claim_codes').select('pickup_code').eq('claim_id', pending.data!.id).single();

  assert.ok((await finder.client.rpc('mark_at_desk', { item_id: item.id })).error, 'students cannot use the desk');
  assert.ifError((await guard.client.rpc('mark_at_desk', { item_id: item.id })).error);
  const { data: atDesk } = await owner.client.from('notifications').select('type').eq('item_id', item.id).eq('type', 'ITEM_AT_DESK');
  assert.equal(atDesk?.length, 1);

  assert.match((await finder.client.rpc('complete_handover', { claim_id: pending.data!.id, pickup_code: 'AAAAAA' })).error?.message ?? '', /does not match/);
  const lookup = await guard.client.rpc('lookup_pickup', { pickup_code: code!.pickup_code.toLowerCase() });
  assert.equal(lookup.data?.student_name, 'Owner Name');
  assert.ok((await finder.client.rpc('lookup_pickup', { pickup_code: code!.pickup_code })).error);

  const done = await guard.client.rpc('complete_pickup', { pickup_code: code!.pickup_code });
  assert.equal(done.data?.status, 'RETURNED');
  assert.ok((await guard.client.rpc('lookup_pickup', { pickup_code: code!.pickup_code })).error, 'codes are single use');

  const { data: log } = await guard.client.from('audit_log').select('action').in('action', ['ITEM_AT_DESK', 'HANDOVER_COMPLETED', 'CLAIM_ACCEPTED']);
  assert.ok((log?.length ?? 0) >= 3);
  assert.deepEqual((await finder.client.from('audit_log').select('id')).data, [], 'students cannot read the log');
});

test('claim conversations: participants only, one unread alert per thread', async () => {
  const item = await report(finder, { title: 'Green notebook', category: 'Books' });
  const thread = (await claim(owner, item.id)).data!;
  assert.ifError((await owner.client.from('messages').insert({ claim_id: thread.id, body: 'Page 1 has my name' })).error);
  assert.ifError((await owner.client.from('messages').insert({ claim_id: thread.id, body: 'Also a coffee stain' })).error);
  assert.ok((await other.client.from('messages').insert({ claim_id: thread.id, body: 'hi' })).error);
  assert.deepEqual((await other.client.from('messages').select('id').eq('claim_id', thread.id)).data, []);

  const { data: seen } = await finder.client.from('messages').select('sender_name, body').eq('claim_id', thread.id).order('created_at');
  assert.deepEqual(seen?.map((message) => message.sender_name), ['Owner', 'Owner']);
  const { data: alerts } = await finder.client.from('notifications').select('id').eq('claim_id', thread.id).eq('type', 'MESSAGE_RECEIVED');
  assert.equal(alerts?.length, 1);

  assert.ifError((await finder.client.rpc('reject_claim', { claim_id: thread.id, note: 'Wrong notebook' })).error);
  assert.match((await owner.client.from('messages').insert({ claim_id: thread.id, body: 'please?' })).error?.message ?? '', /closed/);
});

// --- guards, suspension, leaving ---------------------------------------------------

test('guards suspend and reinstate students; suspended students cannot act', async () => {
  const ivy = await signUp('Ivy');
  const item = await report(finder, { title: 'Brown wallet', category: 'Wallets' });
  const pending = (await claim(ivy, item.id)).data!;

  assert.ok((await finder.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true })).error);
  assert.ok((await guard.client.rpc('set_user_suspension', { user_id: guard.id, suspend: true })).error, 'guards cannot be suspended');
  assert.ifError((await guard.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true, reason: 'Fake claims' })).error);

  const { data: withdrawn } = await finder.client.from('claims').select('status').eq('id', pending.id).single();
  assert.equal(withdrawn?.status, 'WITHDRAWN');
  assert.ok((await ivy.client.from('items').insert({
    type: 'LOST', title: 'Ivy keys', description: 'Bunch of three keys', category: 'Keys', building_code: 'BH', floor_level: 0, item_date: today, contact_info: 'x',
  })).error);

  assert.ifError((await guard.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: false })).error);
  assert.ifError((await claim(ivy, item.id)).error);

  const users = await guard.client.rpc('list_users', { search: 'ivy-' });
  assert.equal(users.data.users.length, 1);
  assert.ok((await finder.client.rpc('list_users', {})).error);
});

test('guards change roles, but not their own', async () => {
  const jay = await signUp('Jay');
  assert.ok((await guard.client.rpc('set_user_role', { user_id: guard.id, new_role: 'USER' })).error);
  assert.ok((await finder.client.rpc('set_user_role', { user_id: jay.id, new_role: 'ADMIN' })).error);
  assert.ifError((await guard.client.rpc('set_user_role', { user_id: jay.id, new_role: 'ADMIN' })).error);
  assert.equal((await jay.client.rpc('guard_analytics', {})).error, null);
});

test('leaving CampusFind removes campus data but keeps the shared login', async () => {
  const kim = await signUp('Kim');
  const mine = await report(kim, { type: 'LOST', title: 'Kim lost umbrella' });
  const exported = await kim.client.rpc('export_my_data');
  assert.equal(exported.data.reports.length, 1);

  assert.ifError((await kim.client.rpc('leave_campus')).error);
  assert.deepEqual((await anon.from('items').select('id').eq('id', mine.id)).data, []);
  const { data: authUser } = await admin.auth.admin.getUserById(kim.id);
  assert.equal(authUser.user?.email, kim.email, 'the shared auth account still exists');
});

// --- campus places -----------------------------------------------------------------

test('the campus structure is public and matches PICT', async () => {
  const { data: buildings, error } = await anon.from('buildings').select('code, name, kind').order('sort');
  assert.ifError(error);
  assert.deepEqual(
    buildings!.map((building) => building.code),
    ['A1', 'A2', 'A3', 'F', 'CANTEEN', 'GH', 'BH', 'FABLAB', 'EDC', 'BASKETBALL', 'GROUND', 'LAWN', 'GATE', 'OTHER']
  );
  assert.equal(buildings!.find((building) => building.code === 'LAWN')!.kind, 'outdoor');
  assert.equal(buildings!.find((building) => building.code === 'OTHER')!.kind, 'unplaced');

  const { data: floors } = await anon.from('floors').select('building_code, level, label, departments').order('level');
  const levels = (code: string) => floors!.filter((floor) => floor.building_code === code).map((floor) => floor.level);
  assert.deepEqual(levels('A1'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('A2'), [0, 1, 2, 3]);
  assert.deepEqual(levels('A3'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('F'), [-1, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('CANTEEN'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('FABLAB'), [0]);
  assert.deepEqual(levels('LAWN'), []);
  const floor = (code: string, level: number) => floors!.find((row) => row.building_code === code && row.level === level)!;
  assert.equal(floor('F', -1).label, 'Basement');
  assert.equal(floor('F', 0).label, 'Ground floor');
  assert.equal(floor('A3', 4).label, '4th floor');
  assert.equal(floor('A3', 5).departments, 'AI&DS, ECE');
  assert.equal(floor('A3', 1).departments, '');
  assert.equal(floor('CANTEEN', 1).departments, 'Canteen');

  const { data: areas } = await anon.from('areas').select('name').eq('building_code', 'A2').eq('level', 1).order('name');
  assert.deepEqual(areas!.map((area) => area.name), ['Corridor', 'Library', 'Reading hall', 'Staircase', 'Washroom']);
});

test('guards manage areas; members cannot; names are unique per floor', async () => {
  const name = `Lab ${run}`;
  assert.ok((await finder.client.from('areas').insert({ building_code: 'A3', level: 2, name })).error, 'members cannot add areas');

  const added = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: `  ${name}  ` }).select().single();
  assert.ifError(added.error);
  assert.equal(added.data.name, name, 'names are trimmed');

  const duplicate = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: name.toUpperCase() });
  assert.equal(duplicate.error?.code, '23505', 'same name in different case is a duplicate');
  assert.ok((await guard.client.from('areas').insert({ building_code: 'A2', level: 9, name })).error, 'the floor must exist');
  assert.ok((await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: 'x' })).error, 'names need 2+ characters');

  // A member's update matches no rows under RLS, so the area is unchanged.
  await finder.client.from('areas').update({ active: false }).eq('id', added.data.id);
  assert.equal((await anon.from('areas').select('active').eq('id', added.data.id).single()).data!.active, true);

  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', added.data.id)).error);
  assert.ok((await guard.client.from('areas').delete().eq('id', added.data.id)).error, 'areas are retired, never deleted');
});

test('a new report needs a building and a floor; outdoor places take neither', async () => {
  const base = { type: 'FOUND', title: 'Place rules pen', description: 'Blue ball pen with a cap', category: 'Stationery', item_date: today, contact_info: 'x' };
  const insert = (place: Record<string, unknown>) =>
    finder.client.from('items').insert({ ...base, ...place }).select('location').single();

  assert.match((await insert({})).error!.message, /Choose where on campus/);
  assert.match((await insert({ building_code: 'A3' })).error!.message, /Choose a floor/);
  assert.match((await insert({ building_code: 'A2', floor_level: 5 })).error!.message, /not in this building/);
  assert.match((await insert({ building_code: 'LAWN', floor_level: 0 })).error!.message, /has no floors/);
  assert.match((await insert({ building_code: 'NOPE', floor_level: 0 })).error!.message, /Unknown campus place/);

  assert.equal((await insert({ building_code: 'A3', floor_level: 2 })).data!.location, 'A3 building, 2nd floor');
  assert.equal((await insert({ building_code: 'F', floor_level: -1 })).data!.location, 'F building, Basement');
  assert.equal((await insert({ building_code: 'BASKETBALL' })).data!.location, 'Basketball court');
  assert.equal((await insert({ building_code: 'OTHER' })).data!.location, 'Not sure / somewhere else');
});

test('an area must be on the chosen floor, and the database writes the label', async () => {
  const { data: library } = await anon.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  const item = await report(finder, { title: 'Library label book', category: 'Books', area_id: library!.id });
  assert.equal(item.location, 'A2 building, 1st floor, Library');

  assert.match((await finder.client.from('items').update({ floor_level: 2 }).eq('id', item.id)).error!.message, /area is not on this floor/);
  assert.ok((await finder.client.from('items').update({ location: 'Anywhere I like' }).eq('id', item.id)).error, 'location is not client-writable');
  assert.ok((await finder.client.from('items').insert({
    type: 'FOUND', title: 'Sneaky label', description: 'Trying to write the label', category: 'Keys',
    building_code: 'A2', floor_level: 1, location: 'Moon', item_date: today, contact_info: 'x',
  })).error, 'location cannot be inserted either');

  // Moving the report re-labels it.
  assert.ifError((await finder.client.from('items').update({ building_code: 'GROUND', floor_level: null, area_id: null }).eq('id', item.id)).error);
  assert.equal((await anon.from('items').select('location').eq('id', item.id).single()).data!.location, 'Volleyball / cricket ground');
});

test('renaming an area re-labels its reports; a retired area stays on old reports only', async () => {
  const area = (await guard.client.from('areas').insert({ building_code: 'A3', level: 3, name: `Lab A ${run}` }).select().single()).data!;
  const item = await report(finder, { title: 'Area rename charger', category: 'Electronics', building_code: 'A3', floor_level: 3, area_id: area.id });

  assert.ifError((await guard.client.from('areas').update({ name: `Lab B ${run}` }).eq('id', area.id)).error);
  assert.equal((await anon.from('items').select('location').eq('id', item.id).single()).data!.location, `A3 building, 3rd floor, Lab B ${run}`);

  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', area.id)).error);
  // The old report can still be edited...
  assert.ifError((await finder.client.from('items').update({ title: 'Area rename charger (white)' }).eq('id', item.id)).error);
  // ...but nobody can newly pick the retired area.
  const fresh = await finder.client.from('items').insert({
    type: 'FOUND', title: 'Retired area pen', description: 'Pen left in a retired area', category: 'Stationery',
    building_code: 'A3', floor_level: 3, area_id: area.id, item_date: today, contact_info: 'x',
  });
  assert.match(fresh.error!.message, /area is not on this floor/);
});

/** A report as it existed before places: an old location name and no building. */
const legacyReport = async (who: Session, location: string, title: string) => {
  const [row] = await sql.begin(async (tx) => {
    // With the write trigger off, the row looks exactly like one saved before this change.
    await tx`alter table campus.items disable trigger items_before_write`;
    const inserted = await tx`
      insert into campus.items (reporter_id, reporter_name, type, title, description, category, location, item_date, contact_info)
      values (${who.id}, 'Legacy', 'FOUND', ${title}, 'Reported before the campus model existed', 'Other', ${location}, ${today}, 'x')
      returning id`;
    await tx`alter table campus.items enable trigger items_before_write`;
    return inserted;
  });
  return row.id as string;
};

test('old reports are placed only when the old location is unambiguous', async () => {
  const library = await legacyReport(finder, 'Library', `Legacy library ${run}`);
  const canteen = await legacyReport(finder, 'Canteen Area', `Legacy canteen ${run}`);
  const hostel = await legacyReport(finder, 'Hostel', `Legacy hostel ${run}`);
  const parking = await legacyReport(finder, 'Parking', `Legacy parking ${run}`);
  const [{ updated_at: before }] = await sql`select updated_at from campus.items where id = ${library}`;

  await sql`select campus_private.place_legacy_items()`;

  const rows = await sql`select id, location, building_code, floor_level, updated_at from campus.items where id in ${sql([library, canteen, hostel, parking])}`;
  const byId = new Map(rows.map((row) => [row.id as string, row]));
  assert.equal(byId.get(library)!.location, 'A2 building, 1st floor, Library');
  assert.deepEqual(byId.get(library)!.updated_at, before, 'placing old reports does not touch updated_at');
  assert.equal(byId.get(canteen)!.building_code, 'CANTEEN');
  assert.equal(byId.get(canteen)!.floor_level, null, 'the canteen spans two floors, so no floor is guessed');
  assert.equal(byId.get(canteen)!.location, 'Canteen building');
  assert.equal(byId.get(hostel)!.building_code, null);
  assert.equal(byId.get(hostel)!.location, 'Hostel', 'ambiguous places keep their old text');
  assert.equal(byId.get(parking)!.location, 'Parking');

  // An unplaced report still works everywhere.
  assert.ifError((await finder.client.from('items').update({ title: `Legacy hostel ${run} (edited)` }).eq('id', hostel)).error);
  assert.equal((await anon.from('items').select('location').eq('id', hostel).single()).data!.location, 'Hostel');
  assert.ifError((await finder.client.rpc('set_item_status', { item_id: parking, new_status: 'RETURNED' })).error);
  assert.equal((await anon.from('items').select('location, status').eq('id', parking).single()).data!.location, 'Parking');
  // A half-placed one (canteen, no floor) can be edited without choosing a floor.
  assert.ifError((await finder.client.from('items').update({ title: `Legacy canteen ${run} (edited)` }).eq('id', canteen)).error);

  // Placing it later applies the normal rules.
  assert.match((await finder.client.from('items').update({ building_code: 'BH' }).eq('id', hostel)).error!.message, /Choose a floor/);
  assert.ifError((await finder.client.from('items').update({ building_code: 'BH', floor_level: 2 }).eq('id', hostel)).error);
  assert.equal((await anon.from('items').select('location').eq('id', hostel).single()).data!.location, "Boys' hostel, 2nd floor");
});

test("the chat helper's place list matches the database", async () => {
  const { data: buildings } = await anon.from('buildings').select('code, name');
  const { data: floors } = await anon.from('floors').select('building_code, level').order('level');
  const fromDatabase = Object.fromEntries(
    buildings!.map((building) => [
      building.code,
      { name: building.name, levels: floors!.filter((floor) => floor.building_code === building.code).map((floor) => floor.level) },
    ])
  );
  assert.deepEqual(fromDatabase, PLACES);
});

test("every area the chat helper names is a seeded, active area", async () => {
  const { data: areas, error } = await anon.from('areas').select('building_code, level, name').eq('active', true);
  assert.ifError(error);
  const known = new Set(areas!.map((area) => `${area.building_code}|${area.level}|${area.name}`));
  for (const [phrase, place] of PLACE_ALIASES) {
    if (place.area === undefined) continue;
    const key = `${place.building}|${place.level}|${place.area}`;
    assert.ok(known.has(key), `"${phrase}" names ${key}, which is not an active area in the database`);
  }
});

// --- map, insights, expiry ------------------------------------------------------------

test('campus heat is public and counts by place; insights are guard-only', async () => {
  type Heat = { building_code: string | null; floor_level: number | null; area_id: string | null; total: number; lost: number; found: number };
  const { data: library } = await anon.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  const heat = async (args: Record<string, unknown>) => {
    const { data, error } = await anon.rpc('campus_heat', args);
    assert.ifError(error);
    return data as Heat[];
  };
  const totalAt = (rows: Heat[], match: (row: Heat) => boolean) =>
    rows.filter(match).reduce((sum, row) => sum + Number(row.total), 0);
  const inLibrary = (row: Heat) => row.area_id === library!.id;
  const onCourt = (row: Heat) => row.building_code === 'BASKETBALL';

  const before = await heat({ status_filter: 'ALL' });
  await report(finder, { type: 'LOST', title: 'Heat test glasses', area_id: library!.id });
  await report(finder, { title: 'Heat test bottle', building_code: 'BASKETBALL', floor_level: null });
  const after = await heat({ status_filter: 'ALL' });

  assert.equal(totalAt(after, inLibrary), totalAt(before, inLibrary) + 1);
  assert.equal(totalAt(after, onCourt), totalAt(before, onCourt) + 1);
  const libraryRow = after.find(inLibrary)!;
  assert.equal(libraryRow.building_code, 'A2');
  assert.equal(libraryRow.floor_level, 1);
  assert.equal(Number(libraryRow.total), Number(libraryRow.lost) + Number(libraryRow.found));
  assert.equal(after.find(onCourt)!.floor_level, null);

  const lostOnly = await heat({ report_type: 'LOST', status_filter: 'OPEN' });
  assert.ok(lostOnly.length > 0);
  assert.ok(lostOnly.every((row) => Number(row.found) === 0));
  assert.ok((await anon.rpc('map_summary', { status_filter: 'ALL' })).error, 'the old map function is gone');

  const insights = await guard.client.rpc('guard_analytics', { weeks: 8 });
  assert.equal(insights.data.weekly.length, 8);
  assert.ok(insights.data.returned >= 1);
  assert.ok(
    insights.data.hot_spots.some((spot: { label: string }) => spot.label === 'A2 building'),
    `hot spots are grouped by building, got ${JSON.stringify(insights.data.hot_spots)}`
  );
  assert.ok((await finder.client.rpc('guard_analytics', {})).error);
});

test('stale reports get a reminder, then are archived; guards can donate them', async () => {
  const item = await report(finder, { title: 'Old grey scarf', category: 'Clothing' });
  await sql`update campus.items set last_active_at = now() - interval '55 days' where id = ${item.id}`;
  await sql`select campus_private.run_expiry_sweep()`;
  const { data: reminder } = await finder.client.from('notifications').select('type').eq('item_id', item.id);
  assert.deepEqual(reminder?.map((alert) => alert.type), ['REPORT_EXPIRING']);

  assert.ifError((await finder.client.rpc('renew_item', { item_id: item.id })).error);
  await sql`update campus.items set last_active_at = now() - interval '61 days' where id = ${item.id}`;
  await sql`select campus_private.run_expiry_sweep()`;
  const { data: archived } = await anon.from('items').select('status').eq('id', item.id).single();
  assert.equal(archived?.status, 'ARCHIVED');

  assert.ok((await guard.client.rpc('dispose_item', { item_id: item.id, outcome: 'BURNED' })).error);
  assert.ifError((await guard.client.rpc('dispose_item', { item_id: item.id, outcome: 'DONATED', note: 'Charity box' })).error);
  const [{ cron_jobs }] = await sql`select count(*)::int as cron_jobs from cron.job where jobname = 'campus-expiry-sweep'`;
  assert.equal(cron_jobs, 1);
});

// --- semantic matching (Edge Functions + pgvector) -----------------------------------------

const callFunction = async (name: string, body: unknown, who?: Session) => {
  const token = who ? (await who.client.auth.getSession()).data.session!.access_token : PUBLIC_KEY;
  const res = await fetch(`${API_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};

test('meaning-based matching alerts the owner even with different words', async () => {
  const found = await report(finder, {
    title: 'White earbuds charging case', category: 'Electronics', building_code: 'CANTEEN', floor_level: 0,
    description: 'Small white wireless earphone case found on a canteen table',
  });
  assert.equal((await callFunction('embed-item', { item_id: found.id }, other)).status, 403, 'only the reporter can embed');
  assert.equal((await callFunction('embed-item', { item_id: found.id }, finder)).status, 200);

  const lost = await report(owner, {
    type: 'LOST', title: 'Lost my AirPods', category: 'Electronics', building_code: 'CANTEEN', floor_level: 0,
    description: 'Apple AirPods Pro in their white case, left after lunch',
  });
  const embedded = await callFunction('embed-item', { item_id: lost.id }, owner);
  assert.equal(embedded.status, 200);
  assert.ok(embedded.data.alerts_created >= 1, `expected a match alert, got ${JSON.stringify(embedded.data)}`);

  const { data: alerts } = await owner.client.from('notifications').select('type, item_id').eq('type', 'MATCH_FOUND').eq('matched_item_id', lost.id);
  assert.deepEqual(alerts, [{ type: 'MATCH_FOUND', item_id: found.id }]);

  // An unrelated report in the same category does not match.
  const unrelated = await report(other, {
    type: 'LOST', title: 'Lost Casio calculator', category: 'Electronics', building_code: 'A3', floor_level: 2,
    description: 'Scientific calculator with a cracked screen, model fx-991',
  });
  assert.equal((await callFunction('embed-item', { item_id: unrelated.id }, other)).data.alerts_created, 0);
});

test('the chat assistant finds reports by meaning', async () => {
  const chat = await callFunction('assistant', { text: 'I lost my apple airpods near the canteen yesterday' });
  assert.equal(chat.status, 200);
  assert.equal(chat.data.draft.type, 'LOST');
  assert.equal(chat.data.draft.category, 'Electronics');
  assert.equal(chat.data.draft.building, 'CANTEEN');
  assert.deepEqual(chat.data.missing, ['level']);
  assert.match(chat.data.reply, /Which floor of the Canteen building\?/);
  assert.ok(chat.data.matches.some((item: { title: string }) => item.title === 'White earbuds charging case'),
    `matches were ${JSON.stringify(chat.data.matches.map((item: { title: string }) => item.title))}`);
});

// --- sign-up rules -----------------------------------------------------------------

test('campus sign-ups can be limited to campus email domains', async () => {
  await sql`update campus_private.settings set value = '["pict.edu"]' where key = 'allowed_email_domains'`;
  try {
    const outsider = await newClient().auth.signUp({
      email: `outsider-${run}@gmail.com`, password: 'password123', options: { data: { app: 'campus', name: 'Out' } },
    });
    assert.match(outsider.error?.message ?? '', /campus email/);
    // The other app sharing this project is not restricted.
    const voter = await newClient().auth.signUp({ email: `voter2-${run}@gmail.com`, password: 'password123' });
    assert.ifError(voter.error);
    if (voter.data.user) createdUsers.push(voter.data.user.id);
  } finally {
    await sql`update campus_private.settings set value = '[]' where key = 'allowed_email_domains'`;
  }
});

test('sign-up sends a real confirmation email (caught by Mailpit)', async () => {
  const email = emailFor('Mailcheck');
  const signUpResult = await newClient().auth.signUp({
    email, password: 'password123', options: { data: { app: 'campus', name: 'Mail Check' } },
  });
  assert.ifError(signUpResult.error);
  createdUsers.push(signUpResult.data.user!.id);
  // Not confirmed yet: no sign-in.
  assert.ok((await newClient().auth.signInWithPassword({ email, password: 'password123' })).error);

  let link = '';
  for (let attempt = 0; attempt < 20 && !link; attempt += 1) {
    const search = await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`).then((res) => res.json());
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = await fetch(`${env.MAILPIT_URL}/api/v1/message/${id}`).then((res) => res.json());
      link = (message.Text as string).match(/https?:\/\/\S+verify\S+/)?.[0] ?? '';
    }
    if (!link) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(link, 'confirmation email arrived');
  await fetch(link, { redirect: 'manual' });
  assert.ifError((await newClient().auth.signInWithPassword({ email, password: 'password123' })).error);
});

test('the private campus functions are not executable by public, anon or authenticated', async () => {
  const names = ['areas_before_write', 'floor_label', 'place_label', 'items_before_write', 'areas_after_rename', 'place_legacy_items'];
  const rows = await sql`
    select p.proname,
           has_function_privilege('public', p.oid, 'execute') as by_public,
           has_function_privilege('anon', p.oid, 'execute') as by_anon,
           has_function_privilege('authenticated', p.oid, 'execute') as by_authenticated
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus_private' and p.proname = any(${names})`;
  assert.deepEqual(rows.map((row) => row.proname).sort(), [...names].sort(), 'all six functions exist');
  for (const row of rows) {
    assert.deepEqual(
      [row.by_public, row.by_anon, row.by_authenticated], [false, false, false],
      `${row.proname} must not be executable by public, anon or authenticated`
    );
  }
});
