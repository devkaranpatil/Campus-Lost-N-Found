/** Shared by the custody tests: real users on the local stack, RLS in force. */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';

const env = Object.fromEntries(
  execSync('npx supabase status -o env', { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => [match[1], match[2]])
);
assert.ok(env.API_URL?.includes('127.0.0.1'), 'Refusing to run: tests only run against the local stack');

export const sql = postgres(env.DB_URL, { max: 2 });
const secret = env.SECRET_KEY || env.SERVICE_ROLE_KEY;
const auth = createClient(env.API_URL, secret, { auth: { persistSession: false } });
/** Acts as the Edge Functions do. */
export const service = createClient(env.API_URL, secret, { auth: { persistSession: false }, db: { schema: 'campus' } });
const newClient = () =>
  createClient(env.API_URL, env.PUBLISHABLE_KEY || env.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }, db: { schema: 'campus' },
  });
export const anon = newClient();

export type Role = 'STUDENT' | 'GUARD' | 'ADMIN' | 'PRINCIPAL';
export type Session = { client: SupabaseClient; id: string; email: string; name: string };
const users: string[] = [];
const run = Date.now().toString(36);
let count = 0;

export const signUp = async (name: string, role: Role = 'STUDENT'): Promise<Session> => {
  const email = `${name.toLowerCase()}-${run}-${(count += 1)}@campus.test`;
  const { data, error } = await auth.auth.admin.createUser({
    email, password: 'password123', email_confirm: true, user_metadata: { app: 'campus', name },
  });
  assert.ifError(error);
  users.push(data.user!.id);
  if (role !== 'STUDENT') await sql`update campus.profiles set role = ${role} where id = ${data.user!.id}`;
  const client = newClient();
  assert.ifError((await client.auth.signInWithPassword({ email, password: 'password123' })).error);
  return { client, id: data.user!.id, email, name };
};

/** Calls a function and returns its data, failing the test on any error. */
export const call = async (who: { client: SupabaseClient }, fn: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await who.client.rpc(fn, args);
  assert.ifError(error);
  return data;
};
/** Asserts the call is refused, optionally with this message. */
export const refused = async (who: { client: SupabaseClient }, fn: string, args: Record<string, unknown>, message?: RegExp) => {
  const { error } = await who.client.rpc(fn, args);
  assert.ok(error, `${fn} should have been refused`);
  if (message) assert.match(error.message, message);
};

/** Calls an Edge Function over HTTP, signed in as `who` or signed out. */
export const callFunction = async (name: string, body: unknown, who?: Session) => {
  const key = env.PUBLISHABLE_KEY || env.ANON_KEY;
  const token = who ? (await who.client.auth.getSession()).data.session!.access_token : key;
  const res = await fetch(`${env.API_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};

/** A made-up meaning vector: the same axis matches, a different one doesn't. */
let axis = 0;
export const newAxis = () => (axis = (axis + 1) % 384);
export const vector = (on: number) => JSON.stringify(Array.from({ length: 384 }, (_, i) => (i === on ? 1 : 0)));

export const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

const uploads: string[] = [];
/** Uploads a tiny photo as this guard and returns its path. */
export const photo = async (guard: Session) => {
  const path = `${guard.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await guard.client.storage.from('campus-desk-photos').upload(path, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' });
  assert.ifError(error);
  uploads.push(path);
  return path;
};

export const logItem = async (guard: Session, on: number | null, fields: Record<string, unknown> = {}) => {
  const item = await call(guard, 'log_desk_item', {
    item_title: 'Blue steel bottle', item_description: 'Steel bottle with a dented base', item_category: 'Other',
    building: 'A2', floor: 1, marks: 'Sticker of a rocket', photo_paths: [await photo(guard)], ...fields,
  });
  if (on !== null) {
    assert.ifError((await service.rpc('service_store_desk_embedding', { for_item: item.item_id, vec: vector(on) })).error);
  }
  return item as { item_id: string; tag: number; receipt: string; high_value: boolean; finder_linked: boolean };
};

export const submit = (student: Session, on: number, fields: Record<string, unknown> = {}) =>
  service.rpc('service_submit_request', {
    student: student.id, vec: vector(on),
    details: { title: 'My blue bottle', description: 'A blue bottle I left in the library', category: 'Other',
      building_code: 'A2', floor_level: 1, lost_on: today, roll_number: '21CS042', contact_number: '9000000000', ...fields },
  });
export const ask = async (student: Session, on: number, fields: Record<string, unknown> = {}) => {
  const { data, error } = await submit(student, on, fields);
  assert.ifError(error);
  return data as { request_id: string; state: string };
};

/** Answers the questions until an admin has the case. */
export const answer = async (student: Session, id: string) => {
  for (let i = 0; i < 6; i += 1) {
    const mine = await call(student, 'my_request', { for_request: id });
    if (mine.state !== 'QUESTIONS') return;
    await call(student, 'send_request_message', { for_request: id, body: `Answer ${i + 1}` });
  }
  assert.fail('the questions never ended');
};

export const tidy = async () => {
  try {
    await sql`delete from campus.requests where student_ref = any(${users})`;
    await sql`update campus.stock_counts set finished_at = now() where finished_at is null`;
    await sql`delete from campus.requests where item_id in (select id from campus.desk_items where logged_by = any(${users}))`;
    await sql`delete from campus.desk_items where logged_by = any(${users})`;
  } finally {
    // Always runs, so a failed cleanup can't leave accounts behind or hang the tests.
    if (uploads.length) await auth.storage.from('campus-desk-photos').remove(uploads);
    for (const id of users) await auth.auth.admin.deleteUser(id);
    await sql.end();
  }
};
