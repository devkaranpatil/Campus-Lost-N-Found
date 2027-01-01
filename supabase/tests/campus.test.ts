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

let finder: Session;
let reviewer: Session;

before(async () => {
  finder = await signUp('Finder');
  reviewer = await signUp('Reviewer');
  await sql`update campus.profiles set role = 'ADMIN' where id = ${reviewer.id}`;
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
  assert.deepEqual(mine, { name: 'Finder', role: 'STUDENT' });

  const voter = await signUp('Voter', { campus: false });
  const { data: none } = await voter.client.from('profiles').select('id').eq('id', voter.id);
  assert.deepEqual(none, []);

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

// --- saved roll and contact number ---------------------------------------------------

test('a saved contact is readable only by the student, even for reviewers', async () => {
  const lena = await signUp('Lena');
  const other = await signUp('Milan');
  const principal = await signUp('Prin', 'PRINCIPAL');
  const saved = { roll_number: '21CS042', contact_number: '9000000000' };
  assert.ifError((await lena.client.from('saved_contacts').upsert({ user_id: lena.id, ...saved })).error);
  assert.deepEqual((await lena.client.from('saved_contacts').select('roll_number, contact_number')).data, [saved]);
  for (const reader of [other, principal]) assert.deepEqual((await reader.client.from('saved_contacts').select('*')).data, []);
  // The principal has no row yet, so only the ownership rule can refuse this.
  assert.equal((await other.client.from('saved_contacts').insert({ user_id: principal.id, ...saved })).error?.code, '42501', 'nobody can write for someone else');
  assert.ok((await lena.client.from('saved_contacts').update({ contact_number: '12' }).eq('user_id', lena.id)).error, 'too short');
  assert.deepEqual((await lena.client.rpc('export_my_data')).data.saved_contact, saved);
  assert.ifError((await lena.client.rpc('leave_campus')).error);
  assert.equal((await sql`select 1 from campus.saved_contacts where user_id = ${lena.id}`).length, 0);
});

// --- leaving ---------------------------------------------------

test('leaving removes campus data and the login', async () => {
  const kim = await signUp('Kim');
  // A report from the old app.
  const [mine] = await sql`insert into campus.items (reporter_id, type, title, description, category, building_code, floor_level, location, item_date, contact_info)
    values (${kim.id}, 'LOST', 'Kim lost umbrella', 'A long black umbrella', 'Other', 'A2', 1, 'x', ${today}, 'Room 4') returning id`;
  const exported = await kim.client.rpc('export_my_data');
  assert.equal(exported.data.reports.length, 1);

  assert.ifError((await kim.client.rpc('leave_campus')).error);
  assert.equal((await sql`select 1 from campus.items where id = ${mine.id}`).length, 0);
  assert.equal((await sql`select 1 from auth.users where id = ${kim.id} or email = ${kim.email}`).length, 0, 'the email address is gone');
  assert.ok((await kim.client.auth.refreshSession()).error, 'the old session is dead');
  assert.ok((await kim.client.from('profiles').insert({ id: kim.id, name: 'Kim', email: kim.email })).error, 'an access token that is still valid cannot bring the profile back');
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

test('admins manage areas; members cannot; names are unique per floor', async () => {
  const name = `Lab ${run}`;
  assert.ok((await finder.client.from('areas').insert({ building_code: 'A3', level: 2, name })).error, 'members cannot add areas');

  const added = await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: `  ${name}  ` }).select().single();
  assert.ifError(added.error);
  assert.equal(added.data.name, name, 'names are trimmed');

  const duplicate = await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: name.toUpperCase() });
  assert.equal(duplicate.error?.code, '23505', 'same name in different case is a duplicate');
  assert.ok((await reviewer.client.from('areas').insert({ building_code: 'A2', level: 9, name })).error, 'the floor must exist');
  assert.ok((await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: 'x' })).error, 'names need 2+ characters');

  // A member's update matches no rows under RLS, so the area is unchanged.
  await finder.client.from('areas').update({ active: false }).eq('id', added.data.id);
  assert.equal((await anon.from('areas').select('active').eq('id', added.data.id).single()).data!.active, true);

  assert.ifError((await reviewer.client.from('areas').update({ active: false }).eq('id', added.data.id)).error);
  assert.ok((await reviewer.client.from('areas').delete().eq('id', added.data.id)).error, 'areas are retired, never deleted');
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
