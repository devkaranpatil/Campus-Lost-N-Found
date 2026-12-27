# Custody Rules (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put every custody rule in the database: four roles, desk items, private requests, two-level approval, coded handover, stock counts, disposal and a tamper-evident log.

**Architecture:** New tables in the existing `campus` schema with row-level security and no client write grants. Every change goes through a `security definer` SQL function that checks the caller's role, locks the rows, changes state and writes the log in one transaction. The old student-to-student app keeps working on this branch, with `ADMIN` renamed to `GUARD`, until phases 2 to 4 replace it.

**Tech Stack:** Postgres 17 (Supabase CLI 3.0.0), pgvector, pg_cron, supabase-js 2.119.0, node:test through tsx.

**Spec:** `docs/superpowers/specs/2026-12-24-administration-custody-design.md`

## Global Constraints

- Work on branch `college-custody`. Never run `supabase db push`, `--remote` or anything else against the hosted project.
- Local data stays: use `npx supabase migration up`. Do not run `npm run db:reset` without asking the owner.
- Before Task 1, `npm run db:start` must be running and `supabase/.env` must exist (copy `supabase/.env.example`). Never print or commit `.env` files.
- Limits, from the spec: 14 days to collect, 7 days to appeal, 3 live requests, 5 submissions per 7 days, 5 wrong codes, 60 days before disposal, 60 days of rechecking. High-value by default: Electronics and Wallets.
- Every staff decision needs a reason of 5 to 300 characters.
- Functions use `set search_path = ''`, and `execute` is revoked from `public, anon, authenticated` before being granted.
- Commit messages carry no Claude attribution.

## Review Focus

1. Two guards release the same item at the same moment: exactly one handover is recorded (Task 4).
2. A decision arrives with a missing action, item or reason: it is refused and the case does not move (Task 4).
3. A blank, oversized or non-English chat reply: bad ones are refused without skipping a question, and Marathi or emoji text works (Task 3).
4. An item handed in just after midnight in India: it still matches a loss reported for that day, although the server runs on UTC (Task 3).
5. Existing accounts are upgraded: old guards stay guards and gain nothing more (Task 1).

## How this plan was checked

The SQL and tests below were run on a separate throwaway Supabase stack before being written here. Each task's tests passed with only that task's migrations applied, 60 of 60 tests pass at the end, `supabase db advisors --level warn` reported nothing, and the frontend built, linted and passed its unit tests. The Playwright tests were not run, so Task 6 runs them.

## Files

| File | Responsibility |
|---|---|
| `supabase/migrations/20261224100000_staff_roles.sql` | Four roles and the checks everything else uses |
| `supabase/migrations/20261224101000_audit_events.sql` | Permanent log, role changes, suspension |
| `supabase/migrations/20261224102000_desk_items.sql` | Items, receipts, corrections, private photos |
| `supabase/migrations/20261224103000_requests.sql` | Requests, matching, chat, case opening |
| `supabase/migrations/20261224104000_review_and_release.sql` | Decisions, appeals, codes, handover |
| `supabase/migrations/20261224105000_oversight.sql` | Stock counts, disposal, deadlines, red flags |
| `supabase/tests/support.ts` | Test users and helpers |
| `supabase/tests/custody.test.ts` | Rule tests |

---

### Task 1: Roles and the permanent log

**Files:**
- Create: the first two migrations, `supabase/tests/support.ts`, `supabase/tests/custody.test.ts`
- Modify: `package.json`, `supabase/seed.sql`, `supabase/tests/campus.test.ts`, `supabase/functions/embed-item/index.ts`, two e2e specs, and the frontend files in the patch
- Delete: `frontend/src/components/guard/PeopleManager.tsx` (the admin dashboard replaces it in phase 3)

**Interfaces:**
- Produces: `campus_private.my_role() text`, `require_role(variadic text[]) uuid`, `is_reviewer() boolean`, `clean_reason(text) text`, `record_event(what, target_kind, target, why, before_values, after_values)`; `campus.set_user_role(user_id, new_role, reason)`, `campus.set_user_suspension(user_id, suspend, reason)`, `campus.verify_log()`
- Produces for tests: `signUp(name, role)`, `call`, `refused`, `vector`, `newAxis`, `logItem`, `submit`, `ask`, `answer`, `tidy`

- [ ] **Step 1: Write the test helpers and the first tests**

Create `supabase/tests/support.ts`. Later tasks add lines to `tidy`.

```ts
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

/** A made-up meaning vector: the same axis matches, a different one doesn't. */
let axis = 0;
export const newAxis = () => (axis = (axis + 1) % 384);
export const vector = (on: number) => JSON.stringify(Array.from({ length: 384 }, (_, i) => (i === on ? 1 : 0)));

export const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export const logItem = async (guard: Session, on: number | null, fields: Record<string, unknown> = {}) => {
  const item = await call(guard, 'log_desk_item', {
    item_title: 'Blue steel bottle', item_description: 'Steel bottle with a dented base', item_category: 'Other',
    building: 'A2', floor: 1, marks: 'Sticker of a rocket', photo_paths: [`${guard.id}/${crypto.randomUUID()}.jpg`], ...fields,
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
  for (const id of users) await auth.auth.admin.deleteUser(id);
  await sql.end();
};
```

Create `supabase/tests/custody.test.ts`:

```ts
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
```

In `package.json`, run test files one at a time, because they share one database:

```json
"test:db": "tsx --test --test-concurrency=1 supabase/tests/*.test.ts",
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx tsx --test supabase/tests/custody.test.ts`
Expected: the new tests FAIL (the `GUARD` role is refused by the old role check)

- [ ] **Step 3: Write the migrations**

Create `supabase/migrations/20261224100000_staff_roles.sql`:

```sql
-- =============================================================================
-- Four roles instead of two. The old ADMIN meant "guard", so it becomes GUARD;
-- ADMIN and PRINCIPAL are new levels above it.
-- =============================================================================
alter table campus.profiles drop constraint profiles_role_check;
update campus.profiles set role = case role when 'ADMIN' then 'GUARD' else 'STUDENT' end;
alter table campus.profiles
  alter column role set default 'STUDENT',
  add constraint profiles_role_check check (role in ('STUDENT', 'GUARD', 'ADMIN', 'PRINCIPAL'));

-- The caller's role; null when signed out, not a member, or suspended.
create function campus_private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from campus.profiles where id = (select auth.uid()) and suspended_at is null
$$;

create function campus_private.require_role(variadic allowed text[]) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(campus_private.my_role() = any (allowed), false) then
    return (select auth.uid());
  end if;
  raise exception 'Your account can''t do this' using errcode = '42501';
end;
$$;

-- The old guard tools keep working for guards only, until they are removed.
create or replace function campus_private.is_guard() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(campus_private.my_role() = 'GUARD', false)
$$;

create function campus_private.is_reviewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(campus_private.my_role() in ('ADMIN', 'PRINCIPAL'), false)
$$;

-- Every reason a member of staff gives goes through this.
create function campus_private.clean_reason(why text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if char_length(btrim(coalesce(why, ''))) not between 5 and 300 then
    raise exception 'Give a reason of 5 to 300 characters' using errcode = 'P0001';
  end if;
  return btrim(why);
end;
$$;

drop policy "profiles: read own, guards read all" on campus.profiles;
create policy "profiles: read own, reviewers read all" on campus.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select campus_private.is_reviewer()));

drop policy "profiles: join as a student" on campus.profiles;
create policy "profiles: join as a student" on campus.profiles
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and role = 'STUDENT'
    and suspended_at is null
    and email = ((select auth.jwt()) ->> 'email')
  );

-- Areas are looked after by admins now.
drop policy "areas: guards add" on campus.areas;
drop policy "areas: guards edit" on campus.areas;
create policy "areas: reviewers add" on campus.areas
  for insert to authenticated with check ((select campus_private.is_reviewer()));
create policy "areas: reviewers edit" on campus.areas
  for update to authenticated
  using ((select campus_private.is_reviewer())) with check ((select campus_private.is_reviewer()));

-- People lists: same bodies as before, reviewers instead of guards.
do $$
declare
  fn text;
begin
  foreach fn in array array['campus.list_users(text,text,boolean,int)', 'campus.user_history(uuid)'] loop
    execute replace(pg_get_functiondef(fn::regprocedure),
      'campus_private.require_guard()', 'campus_private.require_role(''ADMIN'', ''PRINCIPAL'')');
  end loop;
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.my_role()', 'campus_private.require_role(text[])', 'campus_private.is_reviewer()',
    'campus_private.clean_reason(text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus_private.my_role() to authenticated;
grant execute on function campus_private.is_reviewer() to authenticated;
```

Create `supabase/migrations/20261224101000_audit_events.sql`:

```sql
-- =============================================================================
-- The permanent log. Each row carries the hash of the row before it, and
-- nothing can update or delete a row. Actor ids are plain values, so removing
-- an account never removes history.
-- =============================================================================
create table campus.audit_events (
  id bigint primary key,
  actor_id uuid,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id uuid,
  reason text,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null,
  prev_hash text not null,
  hash text not null unique
);
create index audit_events_target_idx on campus.audit_events (target_id, id);
create index audit_events_actor_idx on campus.audit_events (actor_id, action, target_id);

create function campus_private.event_hash(e campus.audit_events) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    e.id, e.actor_id, e.actor_name, e.actor_role, e.action, e.target_type, e.target_id,
    e.reason, e.old_values, e.new_values,
    to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'), e.prev_hash
  )::text, 'UTF8')), 'hex')
$$;

create function campus_private.record_event(
  what text, target_kind text, target uuid, why text default null,
  before_values jsonb default null, after_values jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e campus.audit_events%rowtype;
  previous record;
begin
  -- One writer at a time, so the chain has no gaps or forks.
  perform pg_advisory_xact_lock(hashtextextended('campus.audit_events', 0));
  select id, hash into previous from campus.audit_events order by id desc limit 1;
  e.id := coalesce(previous.id, 0) + 1;
  e.prev_hash := coalesce(previous.hash, 'start');
  e.actor_id := (select auth.uid());
  select name, role into e.actor_name, e.actor_role from campus.profiles where id = e.actor_id;
  e.actor_name := coalesce(e.actor_name, 'System');
  e.actor_role := coalesce(e.actor_role, 'SYSTEM');
  e.action := what;
  e.target_type := target_kind;
  e.target_id := target;
  e.reason := why;
  e.old_values := before_values;
  e.new_values := after_values;
  e.created_at := clock_timestamp();
  e.hash := campus_private.event_hash(e);
  insert into campus.audit_events select e.*;
end;
$$;

create function campus_private.refuse_log_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The log can''t be changed' using errcode = '42501';
end;
$$;
create trigger audit_events_no_change before update or delete on campus.audit_events
  for each row execute function campus_private.refuse_log_change();
create trigger audit_events_no_truncate before truncate on campus.audit_events
  for each statement execute function campus_private.refuse_log_change();

alter table campus.audit_events enable row level security;
create policy "log: own entries, admins see guards, principal sees all" on campus.audit_events
  for select to authenticated
  using (case (select campus_private.my_role())
    when 'PRINCIPAL' then true
    when 'ADMIN' then actor_id = (select auth.uid()) or actor_role = 'GUARD'
    when 'GUARD' then actor_id = (select auth.uid())
    else false
  end);
revoke all on campus.audit_events from public, anon, authenticated, service_role;
grant select on campus.audit_events to authenticated, service_role;

create function campus.verify_log() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  e campus.audit_events%rowtype;
  expected text := 'start';
  checked bigint := 0;
begin
  perform campus_private.require_role('PRINCIPAL');
  for e in select * from campus.audit_events order by id loop
    if e.id <> checked + 1 or e.prev_hash <> expected or e.hash <> campus_private.event_hash(e) then
      return jsonb_build_object('ok', false, 'checked', checked, 'broken_at', e.id);
    end if;
    expected := e.hash;
    checked := checked + 1;
  end loop;
  return jsonb_build_object('ok', true, 'checked', checked, 'latest_hash', expected);
end;
$$;

-- -----------------------------------------------------------------------------
-- Staff roles and suspension
-- -----------------------------------------------------------------------------
drop function campus.set_user_role(uuid, text);
create function campus.set_user_role(user_id uuid, new_role text, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('PRINCIPAL');
  why text := campus_private.clean_reason(set_user_role.reason);
  target campus.profiles%rowtype;
begin
  -- Two principals acting on each other must not both succeed.
  perform 1 from campus.profiles where role = 'PRINCIPAL' order by id for update;
  perform campus_private.require_role('PRINCIPAL');
  if new_role is null or new_role not in ('STUDENT', 'GUARD', 'ADMIN', 'PRINCIPAL') then
    perform campus_private.fail('Unknown role');
  end if;
  if user_id = uid then perform campus_private.fail('You can''t change your own role'); end if;
  select * into target from campus.profiles where id = user_id for update;
  if not found then perform campus_private.fail('User not found'); end if;
  if target.suspended_at is not null then perform campus_private.fail('Reinstate this account first'); end if;
  if new_role <> 'STUDENT' and campus_private.has_live_request(target.id) then
    perform campus_private.fail('This student has an open request. Close it before giving them a staff role');
  end if;
  update campus.profiles set role = new_role where id = target.id;
  perform campus_private.record_event('ROLE_CHANGED', 'USER', target.id, why,
    jsonb_build_object('role', target.role), jsonb_build_object('role', new_role));
  return jsonb_build_object('id', target.id, 'role', new_role);
end;
$$;

-- Replaced once requests exist (next migrations).
create function campus_private.has_live_request(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select false $$;
create function campus_private.close_requests_of(who uuid) returns void
language sql security definer set search_path = '' as $$ select $$;

drop function campus.set_user_suspension(uuid, boolean, text);
drop function campus_private.set_suspension(uuid, uuid, boolean, text);
create function campus.set_user_suspension(user_id uuid, suspend boolean, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN', 'PRINCIPAL');
  why text := campus_private.clean_reason(set_user_suspension.reason);
  target campus.profiles%rowtype;
begin
  -- Two principals acting on each other must not both succeed.
  perform 1 from campus.profiles where role = 'PRINCIPAL' order by id for update;
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  if user_id = uid then perform campus_private.fail('You can''t suspend yourself'); end if;
  select * into target from campus.profiles where id = user_id for update;
  if not found then perform campus_private.fail('User not found'); end if;
  if target.role <> 'STUDENT' and campus_private.my_role() <> 'PRINCIPAL' then
    raise exception 'Only the principal can suspend staff' using errcode = '42501';
  end if;
  if suspend then
    update campus.profiles set suspended_at = now(), suspended_reason = why where id = target.id;
    update campus.claims set status = 'WITHDRAWN', decided_at = now(), decision_note = 'Account suspended.'
      where claimant_id = target.id and status = 'PENDING';
    perform campus_private.close_requests_of(target.id);
  else
    update campus.profiles set suspended_at = null, suspended_reason = null where id = target.id;
  end if;
  perform campus_private.record_event(case when suspend then 'USER_SUSPENDED' else 'USER_REINSTATED' end,
    'USER', target.id, why);
  return jsonb_build_object('id', target.id, 'suspended', suspend);
end;
$$;

create or replace function campus_private.prepare_account_deletion(target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from campus.profiles where id = target_id and role <> 'STUDENT') then
    perform campus_private.fail('Staff accounts can''t leave. Ask the principal to remove your staff role first');
  end if;
  update campus.claims set status = 'WITHDRAWN', decided_at = now()
    where claimant_id = target_id and status = 'PENDING';
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.event_hash(campus.audit_events)',
    'campus_private.record_event(text,text,uuid,text,jsonb,jsonb)',
    'campus_private.refuse_log_change()', 'campus.verify_log()',
    'campus.set_user_role(uuid,text,text)', 'campus.set_user_suspension(uuid,boolean,text)',
    'campus_private.has_live_request(uuid)', 'campus_private.close_requests_of(uuid)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus.verify_log() to authenticated;
grant execute on function campus.set_user_role(uuid, text, text) to authenticated;
grant execute on function campus.set_user_suspension(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Move the existing app to the new role names**

Run `git rm frontend/src/components/guard/PeopleManager.tsx`, then save this patch outside the repository and apply it with `git apply --ignore-whitespace <file>`:

```diff
diff --git a/e2e/tests/accounts.spec.ts b/e2e/tests/accounts.spec.ts
index de94ff1..9dd7033 100644
--- a/e2e/tests/accounts.spec.ts
+++ b/e2e/tests/accounts.spec.ts
@@ -28,5 +28,6 @@ test('account settings: rename, alert preferences, change password', async ({ pa
 });
 
-test('guard suspends a student, who can no longer sign in', async ({ browser, request }) => {
+// Moves to the admin dashboard in phase 3.
+test.fixme('guard suspends a student, who can no longer sign in', async ({ browser, request }) => {
   await registerViaApi(request, 'Rohan');
 
diff --git a/e2e/tests/map-assistant.spec.ts b/e2e/tests/map-assistant.spec.ts
index 1d47937..b3b59ca 100644
--- a/e2e/tests/map-assistant.spec.ts
+++ b/e2e/tests/map-assistant.spec.ts
@@ -123,5 +123,6 @@ test('guards see every report on the campus model and can filter it', async ({ p
 });
 
-test('a guard adds, renames and retires an area; reporters see the change', async ({ browser, page }) => {
+// Moves to the admin dashboard in phase 3.
+test.fixme('a guard adds, renames and retires an area; reporters see the change', async ({ browser, page }) => {
   const name = `E2E area ${runId}`;
   const renamed = `E2E area ${runId} B`;
diff --git a/frontend/src/api/admin.ts b/frontend/src/api/admin.ts
index f915573..804828d 100644
--- a/frontend/src/api/admin.ts
+++ b/frontend/src/api/admin.ts
@@ -102,5 +102,5 @@ interface UserRow {
   name: string;
   email: string;
-  role: 'USER' | 'ADMIN';
+  role: import('../types/user').UserRole;
   suspended_at: string | null;
   suspended_reason: string | null;
@@ -163,11 +163,11 @@ export const getUserHistoryRequest = async (id: string): Promise<UserHistory> =>
 };
 
-export const setUserRoleRequest = async (id: string, role: 'USER' | 'ADMIN'): Promise<ManagedUser> => {
-  check(await supabase.rpc('set_user_role', { user_id: id, new_role: role }));
+export const setUserRoleRequest = async (id: string, role: import('../types/user').UserRole, reason: string): Promise<ManagedUser> => {
+  check(await supabase.rpc('set_user_role', { user_id: id, new_role: role, reason }));
   return (await getUserHistoryRequest(id)).user;
 };
 
-export const setUserSuspensionRequest = async (id: string, suspended: boolean, reason?: string): Promise<ManagedUser> => {
-  check(await supabase.rpc('set_user_suspension', { user_id: id, suspend: suspended, reason: reason ?? null }));
+export const setUserSuspensionRequest = async (id: string, suspended: boolean, reason: string): Promise<ManagedUser> => {
+  check(await supabase.rpc('set_user_suspension', { user_id: id, suspend: suspended, reason }));
   return (await getUserHistoryRequest(id)).user;
 };
diff --git a/frontend/src/api/auth.ts b/frontend/src/api/auth.ts
index 3650a80..72e62dd 100644
--- a/frontend/src/api/auth.ts
+++ b/frontend/src/api/auth.ts
@@ -6,5 +6,5 @@ interface ProfileRow {
   name: string;
   email: string;
-  role: 'USER' | 'ADMIN';
+  role: import('../types/user').UserRole;
   suspended_at: string | null;
   suspended_reason: string | null;
@@ -74,5 +74,5 @@ export const loginRequest = async (payload: { email: string; password: string; g
   const user = await loadCampusUser();
   if (!user) throw new ApiError('Could not load your campus profile');
-  if (payload.guardLogin && user.role !== 'ADMIN') {
+  if (payload.guardLogin && user.role !== 'GUARD') {
     await supabase.auth.signOut();
     throw new ApiError('This account is not authorised for guard access');
diff --git a/frontend/src/api/moderation.ts b/frontend/src/api/moderation.ts
index 30c7fd6..bfb06bc 100644
--- a/frontend/src/api/moderation.ts
+++ b/frontend/src/api/moderation.ts
@@ -34,5 +34,5 @@ const toReport = (row: ReportRow): ModerationReport => {
     _id: row.id,
     item: item ? { _id: item._id, title: item.title, type: item.type, category: item.category, location: item.location, status: item.status, image: item.image } : null,
-    reportedBy: { _id: row.reported_by, id: row.reported_by, name: row.profiles?.name ?? 'A student', email: row.profiles?.email ?? '', role: 'USER' },
+    reportedBy: { _id: row.reported_by, id: row.reported_by, name: row.profiles?.name ?? 'A student', email: row.profiles?.email ?? '', role: 'STUDENT' },
     reason: row.reason,
     details: row.details ?? undefined,
diff --git a/frontend/src/api/supabase.ts b/frontend/src/api/supabase.ts
index 487bd04..040c9ac 100644
--- a/frontend/src/api/supabase.ts
+++ b/frontend/src/api/supabase.ts
@@ -130,5 +130,5 @@ export const toItem = (row: ItemRow): Item => {
         ? { name: accepted?.student_name ?? 'Returned', phone: accepted?.contact_number, returnDate: row.returned_at }
         : undefined,
-    reporter: { _id: row.reporter_id, id: row.reporter_id, name: row.reporter_name, role: 'USER' },
+    reporter: { _id: row.reporter_id, id: row.reporter_id, name: row.reporter_name, role: 'STUDENT' },
     createdAt: row.created_at,
     updatedAt: row.updated_at,
@@ -156,5 +156,5 @@ export const toClaim = (row: ClaimRow): Claim => {
         }
       : null,
-    claimant: { _id: row.claimant_id, id: row.claimant_id, name: row.student_name, email: '', role: 'USER' },
+    claimant: { _id: row.claimant_id, id: row.claimant_id, name: row.student_name, email: '', role: 'STUDENT' },
     status: row.status,
     studentName: row.student_name,
diff --git a/frontend/src/components/claims/ClaimThread.tsx b/frontend/src/components/claims/ClaimThread.tsx
index adfac8f..d558ad3 100644
--- a/frontend/src/components/claims/ClaimThread.tsx
+++ b/frontend/src/components/claims/ClaimThread.tsx
@@ -17,5 +17,5 @@ const formatTime = (value: string) =>
 
 const senderOf = (message: ClaimMessage) =>
-  typeof message.sender === 'string' ? { _id: message.sender, name: 'Someone', role: 'USER' } : message.sender;
+  typeof message.sender === 'string' ? { _id: message.sender, name: 'Someone', role: 'STUDENT' } : message.sender;
 
 /**
@@ -104,5 +104,5 @@ const ClaimThread = ({ claimId, currentUserId, canPost }: ClaimThreadProps) => {
                 <p className="whitespace-pre-wrap break-words">{message.body}</p>
                 <p className={`mt-1 text-[11px] ${mine ? 'text-slate-300' : 'text-slate-400'}`}>
-                  {mine ? 'You' : sender.name}{sender.role === 'ADMIN' ? ' (guard)' : ''} · {formatTime(message.createdAt)}
+                  {mine ? 'You' : sender.name}{sender.role === 'GUARD' ? ' (guard)' : ''} · {formatTime(message.createdAt)}
                 </p>
               </div>
diff --git a/frontend/src/components/guard/ActivityLog.tsx b/frontend/src/components/guard/ActivityLog.tsx
index 380c179..bc83370 100644
--- a/frontend/src/components/guard/ActivityLog.tsx
+++ b/frontend/src/components/guard/ActivityLog.tsx
@@ -62,5 +62,5 @@ const ActivityLog = () => {
               <span className="w-36 shrink-0 font-medium text-slate-900">{ACTION_LABELS[entry.action] || entry.action}</span>
               <span className="min-w-0 flex-1 text-slate-700">{entry.summary}</span>
-              <span className="text-xs text-slate-500">{entry.actor?.name || 'Deleted user'}{entry.actorRole === 'ADMIN' ? ' (guard)' : ''}</span>
+              <span className="text-xs text-slate-500">{entry.actor?.name || 'Deleted user'}{entry.actorRole === 'ADMIN' || entry.actorRole === 'GUARD' ? ' (guard)' : ''}</span>
             </li>
           ))}
diff --git a/frontend/src/components/guard/Insights.tsx b/frontend/src/components/guard/Insights.tsx
index 8116307..14ed370 100644
--- a/frontend/src/components/guard/Insights.tsx
+++ b/frontend/src/components/guard/Insights.tsx
@@ -3,5 +3,4 @@ import { getAnalyticsRequest } from '../../api/admin';
 import type { HeatParams } from '../../api/campus';
 import CampusExplorer from '../campus/CampusExplorer';
-import AreaEditor from './AreaEditor';
 import type { Analytics } from '../../types/admin';
 import { getErrorMessage } from '../../utils/getErrorMessage';
@@ -36,6 +35,4 @@ const Insights = () => {
   const [error, setError] = useState('');
   const [mapView, setMapView] = useState<{ subject: 'ALL' | 'LOST' | 'FOUND' | 'RETURNED' | 'ARCHIVED'; days: number }>({ subject: 'ALL', days: 90 });
-  // Bumped when areas change, so the campus model reloads its structure.
-  const [campusVersion, setCampusVersion] = useState(0);
   const heat: HeatParams = {
     type: mapView.subject === 'LOST' || mapView.subject === 'FOUND' ? mapView.subject : '',
@@ -91,5 +88,4 @@ const Insights = () => {
         <div className="mt-4">
           <CampusExplorer
-            key={campusVersion}
             mode="guard"
             heat={heat}
@@ -98,11 +94,4 @@ const Insights = () => {
         </div>
       </div>
-      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
-        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Areas on each floor</h3>
-        <p className="mt-1 text-sm text-slate-600">
-          Name the rooms and spots people can pick when they report an item. Retired areas stay on old reports.
-        </p>
-        <AreaEditor onChanged={() => setCampusVersion((version) => version + 1)} />
-      </div>
       <div className="grid gap-6 lg:grid-cols-2">
         <RankedList title="Hot spots" rows={data.hotSpots} />
diff --git a/frontend/src/components/layout/Navbar.tsx b/frontend/src/components/layout/Navbar.tsx
index 061ed7e..5612c6e 100644
--- a/frontend/src/components/layout/Navbar.tsx
+++ b/frontend/src/components/layout/Navbar.tsx
@@ -74,5 +74,5 @@ const Navbar = () => {
   if (!loading && !user) return <TopNav />;
 
-  const isAdmin = user?.role === 'ADMIN';
+  const isAdmin = user?.role === 'GUARD';
   const groups = isAdmin ? guardGroups : studentGroups;
   const visibleMobileItems = isAdmin ? guardMobileItems : mobileItems;
diff --git a/frontend/src/components/layout/UserMenu.tsx b/frontend/src/components/layout/UserMenu.tsx
index 8cbaab3..a9e1980 100644
--- a/frontend/src/components/layout/UserMenu.tsx
+++ b/frontend/src/components/layout/UserMenu.tsx
@@ -66,5 +66,5 @@ const UserMenu = ({ placement = 'down', showName = false }: UserMenuProps) => {
           <span className="user-menu-who">
             <strong>{user.name}</strong>
-            <small>{user.role === 'ADMIN' ? 'Campus security' : 'Campus member'}</small>
+            <small>{user.role === 'GUARD' ? 'Campus security' : 'Campus member'}</small>
           </span>
         )}
@@ -117,7 +117,7 @@ const UserMenu = ({ placement = 'down', showName = false }: UserMenuProps) => {
               {user ? (
                 <>
-                  <Link role="menuitem" to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} onClick={close}>
-                    <Icon name={user.role === 'ADMIN' ? 'shield' : 'dashboard'} size={16} />
-                    {user.role === 'ADMIN' ? 'Guard desk' : 'Dashboard'}
+                  <Link role="menuitem" to={user.role === 'GUARD' ? '/admin' : '/dashboard'} onClick={close}>
+                    <Icon name={user.role === 'GUARD' ? 'shield' : 'dashboard'} size={16} />
+                    {user.role === 'GUARD' ? 'Guard desk' : 'Dashboard'}
                   </Link>
                   <Link role="menuitem" to="/account" onClick={close}><Icon name="settings" size={16} /> Profile &amp; settings</Link>
diff --git a/frontend/src/pages/Account.tsx b/frontend/src/pages/Account.tsx
index f5d20ff..d5512d5 100644
--- a/frontend/src/pages/Account.tsx
+++ b/frontend/src/pages/Account.tsx
@@ -159,5 +159,5 @@ const Account = () => {
         <h1 className="page-title">Your settings</h1>
         <p className="mt-2 text-sm text-slate-600">
-          {user?.role === 'ADMIN' ? 'Guard / admin account' : 'Student account'} · {user?.email}
+          {user?.role === 'GUARD' ? 'Guard / admin account' : 'Student account'} · {user?.email}
         </p>
 
diff --git a/frontend/src/pages/GuardDashboard.tsx b/frontend/src/pages/GuardDashboard.tsx
index f20fe90..95d63c5 100644
--- a/frontend/src/pages/GuardDashboard.tsx
+++ b/frontend/src/pages/GuardDashboard.tsx
@@ -17,5 +17,4 @@ import ActivityLog from '../components/guard/ActivityLog';
 import Insights from '../components/guard/Insights';
 import PickupDesk from '../components/guard/PickupDesk';
-import PeopleManager from '../components/guard/PeopleManager';
 import UnclaimedItems from '../components/guard/UnclaimedItems';
 import StatusBadge from '../components/items/StatusBadge';
@@ -28,5 +27,5 @@ import { getErrorMessage } from '../utils/getErrorMessage';
 
 type GuardTab = 'ALL' | 'OPEN' | 'CLAIMED' | 'RETURNED' | 'ARCHIVED';
-type AdminSection = 'ITEMS' | 'REPORTS' | 'PICKUP' | 'UNCLAIMED' | 'PEOPLE' | 'INSIGHTS' | 'ACTIVITY';
+type AdminSection = 'ITEMS' | 'REPORTS' | 'PICKUP' | 'UNCLAIMED' | 'INSIGHTS' | 'ACTIVITY';
 
 const tabs: GuardTab[] = ['ALL', 'OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED'];
@@ -37,5 +36,4 @@ const sectionLabels: Record<AdminSection, string> = {
   PICKUP: 'Pickup desk',
   UNCLAIMED: 'Unclaimed items',
-  PEOPLE: 'People',
   INSIGHTS: 'Insights',
   ACTIVITY: 'Activity log',
@@ -254,5 +252,5 @@ const GuardDashboard = () => {
   }
 
-  if (user?.role !== 'ADMIN') {
+  if (user?.role !== 'GUARD') {
     return <Navigate to="/dashboard" replace />;
   }
@@ -579,6 +577,4 @@ const GuardDashboard = () => {
         ) : section === 'UNCLAIMED' ? (
           <UnclaimedItems />
-        ) : section === 'PEOPLE' ? (
-          <PeopleManager />
         ) : section === 'INSIGHTS' ? (
           <Insights />
diff --git a/frontend/src/pages/Login.tsx b/frontend/src/pages/Login.tsx
index 7c33730..de64f2f 100644
--- a/frontend/src/pages/Login.tsx
+++ b/frontend/src/pages/Login.tsx
@@ -48,5 +48,5 @@ const Login = () => {
       const loggedInUser = await login(email, password, guardLogin);
       // Guards land on the guard desk whichever tab they used to sign in.
-      const destination = from || (loggedInUser.role === 'ADMIN' ? '/admin' : '/dashboard');
+      const destination = from || (loggedInUser.role === 'GUARD' ? '/admin' : '/dashboard');
       navigate(destination, { replace: true });
     } catch (err) {
diff --git a/frontend/src/pages/NotFound.tsx b/frontend/src/pages/NotFound.tsx
index 01eb367..ad321b5 100644
--- a/frontend/src/pages/NotFound.tsx
+++ b/frontend/src/pages/NotFound.tsx
@@ -7,5 +7,5 @@ import { useAuth } from '../hooks/useAuth';
 const NotFound = () => {
   const { user } = useAuth();
-  const home = user ? (user.role === 'ADMIN' ? '/admin' : '/dashboard') : '/';
+  const home = user ? (user.role === 'GUARD' ? '/admin' : '/dashboard') : '/';
 
   return (
diff --git a/frontend/src/routes/AdminRoute.tsx b/frontend/src/routes/AdminRoute.tsx
index b374788..7942d17 100644
--- a/frontend/src/routes/AdminRoute.tsx
+++ b/frontend/src/routes/AdminRoute.tsx
@@ -14,5 +14,5 @@ const AdminRoute = () => {
   }
 
-  if (user?.role !== 'ADMIN') {
+  if (user?.role !== 'GUARD') {
     return <Navigate to="/dashboard" state={{ from: location }} replace />;
   }
diff --git a/frontend/src/routes/ProtectedRoute.tsx b/frontend/src/routes/ProtectedRoute.tsx
index 27195d4..6028a50 100644
--- a/frontend/src/routes/ProtectedRoute.tsx
+++ b/frontend/src/routes/ProtectedRoute.tsx
@@ -12,5 +12,5 @@ interface ProtectedRouteProps {
  * page refresh doesn't briefly bounce a logged-in user to /login.
  *
- * Pass `role="ADMIN"` to also gate a route to a specific role - a
+ * Pass `role="GUARD"` to also gate a route to a specific role - a
  * signed-in user without that role is sent back to /dashboard rather
  * than /login, since they are authenticated, just not authorized.
diff --git a/frontend/src/types/admin.ts b/frontend/src/types/admin.ts
index ec1e49c..14434d1 100644
--- a/frontend/src/types/admin.ts
+++ b/frontend/src/types/admin.ts
@@ -39,5 +39,5 @@ export interface ManagedUser {
   name: string;
   email: string;
-  role: 'USER' | 'ADMIN';
+  role: import('./user').UserRole;
   emailVerified: boolean;
   suspendedAt?: string;
diff --git a/frontend/src/types/user.ts b/frontend/src/types/user.ts
index 051665e..8e5e123 100644
--- a/frontend/src/types/user.ts
+++ b/frontend/src/types/user.ts
@@ -1,3 +1,3 @@
-export type UserRole = 'USER' | 'ADMIN';
+export type UserRole = 'STUDENT' | 'GUARD' | 'ADMIN' | 'PRINCIPAL';
 
 export interface User {
diff --git a/frontend/src/utils/itemOwner.ts b/frontend/src/utils/itemOwner.ts
index 1629618..e5857bf 100644
--- a/frontend/src/utils/itemOwner.ts
+++ b/frontend/src/utils/itemOwner.ts
@@ -9,5 +9,5 @@ export const getReporterId = (item: Item) => {
 export const canManageItem = (item: Item, user: User | null) => {
   if (!user) return false;
-  return user.role === 'ADMIN' || getReporterId(item) === user.id;
+  return user.role === 'GUARD' || getReporterId(item) === user.id;
 };
 
diff --git a/supabase/functions/embed-item/index.ts b/supabase/functions/embed-item/index.ts
index 5951d4f..53ee950 100644
--- a/supabase/functions/embed-item/index.ts
+++ b/supabase/functions/embed-item/index.ts
@@ -25,5 +25,5 @@ Deno.serve(async (req) => {
   ]);
   if (!item) return json({ error: 'Item not found' }, 404);
-  const callerIsGuard = caller?.role === 'ADMIN' && !caller?.suspended_at;
+  const callerIsGuard = caller?.role === 'GUARD' && !caller?.suspended_at;
   if (item.reporter_id !== user.id && !callerIsGuard) {
     return json({ error: 'You can only process your own reports' }, 403);
diff --git a/supabase/tests/campus.test.ts b/supabase/tests/campus.test.ts
index aeab8c9..303436c 100644
--- a/supabase/tests/campus.test.ts
+++ b/supabase/tests/campus.test.ts
@@ -85,4 +85,5 @@ let owner: Session;
 let other: Session;
 let guard: Session;
+let reviewer: Session;
 
 before(async () => {
@@ -91,5 +92,7 @@ before(async () => {
   other = await signUp('Other');
   guard = await signUp('Guard');
-  await sql`update campus.profiles set role = 'ADMIN' where id = ${guard.id}`;
+  await sql`update campus.profiles set role = 'GUARD' where id = ${guard.id}`;
+  reviewer = await signUp('Reviewer');
+  await sql`update campus.profiles set role = 'ADMIN' where id = ${reviewer.id}`;
 });
 
@@ -105,5 +108,5 @@ after(async () => {
 test('campus sign-ups get a profile; other apps sharing the project do not', async () => {
   const { data: mine } = await finder.client.from('profiles').select('name, role').eq('id', finder.id).single();
-  assert.deepEqual(mine, { name: 'Finder', role: 'USER' });
+  assert.deepEqual(mine, { name: 'Finder', role: 'STUDENT' });
 
   const voter = await signUp('Voter', { campus: false });
@@ -269,5 +272,5 @@ test('claim conversations: participants only, one unread alert per thread', asyn
 // --- guards, suspension, leaving ---------------------------------------------------
 
-test('guards suspend and reinstate students; suspended students cannot act', async () => {
+test('admins suspend and reinstate students; suspended students cannot act', async () => {
   const ivy = await signUp('Ivy');
   const item = await report(finder, { title: 'Brown wallet', category: 'Wallets' });
@@ -275,6 +278,6 @@ test('guards suspend and reinstate students; suspended students cannot act', asy
 
   assert.ok((await finder.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true })).error);
-  assert.ok((await guard.client.rpc('set_user_suspension', { user_id: guard.id, suspend: true })).error, 'guards cannot be suspended');
-  assert.ifError((await guard.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true, reason: 'Fake claims' })).error);
+  assert.ok((await guard.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true, reason: 'Fake claims' })).error, 'guards cannot suspend');
+  assert.ifError((await reviewer.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: true, reason: 'Fake claims' })).error);
 
   const { data: withdrawn } = await finder.client.from('claims').select('status').eq('id', pending.id).single();
@@ -284,18 +287,10 @@ test('guards suspend and reinstate students; suspended students cannot act', asy
   })).error);
 
-  assert.ifError((await guard.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: false })).error);
+  assert.ifError((await reviewer.client.rpc('set_user_suspension', { user_id: ivy.id, suspend: false, reason: 'Explained it' })).error);
   assert.ifError((await claim(ivy, item.id)).error);
 
-  const users = await guard.client.rpc('list_users', { search: 'ivy-' });
+  const users = await reviewer.client.rpc('list_users', { search: 'ivy-' });
   assert.equal(users.data.users.length, 1);
-  assert.ok((await finder.client.rpc('list_users', {})).error);
-});
-
-test('guards change roles, but not their own', async () => {
-  const jay = await signUp('Jay');
-  assert.ok((await guard.client.rpc('set_user_role', { user_id: guard.id, new_role: 'USER' })).error);
-  assert.ok((await finder.client.rpc('set_user_role', { user_id: jay.id, new_role: 'ADMIN' })).error);
-  assert.ifError((await guard.client.rpc('set_user_role', { user_id: jay.id, new_role: 'ADMIN' })).error);
-  assert.equal((await jay.client.rpc('guard_analytics', {})).error, null);
+  assert.ok((await guard.client.rpc('list_users', {})).error);
 });
 
@@ -345,16 +340,16 @@ test('the campus structure is public and matches PICT', async () => {
 });
 
-test('guards manage areas; members cannot; names are unique per floor', async () => {
+test('admins manage areas; members cannot; names are unique per floor', async () => {
   const name = `Lab ${run}`;
   assert.ok((await finder.client.from('areas').insert({ building_code: 'A3', level: 2, name })).error, 'members cannot add areas');
 
-  const added = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: `  ${name}  ` }).select().single();
+  const added = await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: `  ${name}  ` }).select().single();
   assert.ifError(added.error);
   assert.equal(added.data.name, name, 'names are trimmed');
 
-  const duplicate = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: name.toUpperCase() });
+  const duplicate = await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: name.toUpperCase() });
   assert.equal(duplicate.error?.code, '23505', 'same name in different case is a duplicate');
-  assert.ok((await guard.client.from('areas').insert({ building_code: 'A2', level: 9, name })).error, 'the floor must exist');
-  assert.ok((await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: 'x' })).error, 'names need 2+ characters');
+  assert.ok((await reviewer.client.from('areas').insert({ building_code: 'A2', level: 9, name })).error, 'the floor must exist');
+  assert.ok((await reviewer.client.from('areas').insert({ building_code: 'A3', level: 2, name: 'x' })).error, 'names need 2+ characters');
 
   // A member's update matches no rows under RLS, so the area is unchanged.
@@ -362,6 +357,6 @@ test('guards manage areas; members cannot; names are unique per floor', async ()
   assert.equal((await anon.from('areas').select('active').eq('id', added.data.id).single()).data!.active, true);
 
-  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', added.data.id)).error);
-  assert.ok((await guard.client.from('areas').delete().eq('id', added.data.id)).error, 'areas are retired, never deleted');
+  assert.ifError((await reviewer.client.from('areas').update({ active: false }).eq('id', added.data.id)).error);
+  assert.ok((await reviewer.client.from('areas').delete().eq('id', added.data.id)).error, 'areas are retired, never deleted');
 });
 
@@ -401,11 +396,11 @@ test('an area must be on the chosen floor, and the database writes the label', a
 
 test('renaming an area re-labels its reports; a retired area stays on old reports only', async () => {
-  const area = (await guard.client.from('areas').insert({ building_code: 'A3', level: 3, name: `Lab A ${run}` }).select().single()).data!;
+  const area = (await reviewer.client.from('areas').insert({ building_code: 'A3', level: 3, name: `Lab A ${run}` }).select().single()).data!;
   const item = await report(finder, { title: 'Area rename charger', category: 'Electronics', building_code: 'A3', floor_level: 3, area_id: area.id });
 
-  assert.ifError((await guard.client.from('areas').update({ name: `Lab B ${run}` }).eq('id', area.id)).error);
+  assert.ifError((await reviewer.client.from('areas').update({ name: `Lab B ${run}` }).eq('id', area.id)).error);
   assert.equal((await anon.from('items').select('location').eq('id', item.id).single()).data!.location, `A3 building, 3rd floor, Lab B ${run}`);
 
-  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', area.id)).error);
+  assert.ifError((await reviewer.client.from('areas').update({ active: false }).eq('id', area.id)).error);
   // The old report can still be edited...
   assert.ifError((await finder.client.from('items').update({ title: 'Area rename charger (white)' }).eq('id', item.id)).error);
```

Replace `supabase/seed.sql`:

```sql
-- Local development only (runs on `supabase start` / `supabase db reset`,
-- never on the hosted project): one demo account per staff role, password pict123.
do $$
declare
  demo record;
begin
  for demo in
    select * from (values
      ('00000000-0000-4000-8000-00000000a001'::uuid, 'guard@pict.edu', 'PICT Guard Desk', 'GUARD'),
      ('00000000-0000-4000-8000-00000000a002'::uuid, 'admin@pict.edu', 'PICT Admin Office', 'ADMIN'),
      ('00000000-0000-4000-8000-00000000a003'::uuid, 'principal@pict.edu', 'PICT Principal', 'PRINCIPAL')
    ) as accounts(id, email, name, role)
  loop
    continue when exists (select 1 from auth.users where email = demo.email);

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', demo.id, 'authenticated', 'authenticated',
      demo.email, extensions.crypt('pict123', extensions.gen_salt('bf')), now(),
      '{"provider": "email", "providers": ["email"]}', jsonb_build_object('app', 'campus', 'name', demo.name),
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), demo.id, demo.id::text,
            jsonb_build_object('sub', demo.id::text, 'email', demo.email, 'email_verified', true),
            'email', now(), now(), now());

    -- The auth.users trigger created the campus profile as a student.
    update campus.profiles set role = demo.role where id = demo.id;
  end loop;
end;
$$;
```

- [ ] **Step 5: Apply the migrations and run every check**

Run: `npx supabase migration up`, then `npm run test:db`. In `frontend/`: `npm run lint`, `npm test`, `npm run build`.
Expected: `pass 28`, `fail 0`. The two semantic matching tests need Edge Functions: if they return 503, run `npm run functions:serve` in another terminal.

- [ ] **Step 6: Check that existing accounts were upgraded**

Sign in to the local app as the demo guard (`guard@pict.edu`). The guard desk must open, without a People tab.

- [ ] **Step 7: Commit**

```bash
git add supabase frontend e2e package.json
git commit -m "Add guard, admin and principal roles and a permanent log"
```


---

### Task 2: Desk items, receipts and corrections

**Files:**
- Create: `supabase/migrations/20261224102000_desk_items.sql`
- Modify: `supabase/tests/custody.test.ts`, `supabase/tests/support.ts`

**Interfaces:**
- Consumes: `require_role`, `clean_reason`, `record_event`, `is_reviewer` from Task 1
- Produces: tables `desk_items`, `desk_item_details`, `desk_item_photos`, `finder_receipts`, `item_corrections`; `campus.log_desk_item(...) jsonb` returning `item_id, tag, receipt, high_value, finder_linked`; `check_receipt(receipt)`, `set_high_value(for_item, valuable, reason)`, `ask_correction(for_item, changes, reason) uuid`, `decide_correction(correction, approve, reason)`
- Produces, private: `notify_role`, `checked_place`, `random_code(int)`, `is_high_value(text)`, `is_staff()`

- [ ] **Step 1: Write the failing tests**

In `tidy` in `support.ts`, add this as the first line:

```ts
  await sql`delete from campus.desk_items where logged_by = any(${users})`;
```

Append to `supabase/tests/custody.test.ts`:

```ts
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
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx tsx --test supabase/tests/custody.test.ts`
Expected: the new tests FAIL (`log_desk_item` does not exist)

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261224102000_desk_items.sql`:

```sql
-- =============================================================================
-- Items the college holds. Only guards log them; nobody edits or deletes them
-- directly. Changes go through a correction an admin approves.
-- =============================================================================
insert into campus_private.settings (key, value) values
  ('high_value_categories', '["Electronics", "Wallets"]'),
  ('collect_days', '14'), ('appeal_days', '7'), ('watch_days', '60'), ('disposal_after_days', '60'),
  ('max_live_requests', '3'), ('max_weekly_requests', '5'), ('max_wrong_codes', '5');

create table campus.desk_items (
  id uuid primary key default gen_random_uuid(),
  tag bigint generated always as identity (start with 1001) unique,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  category text not null check (category = any (campus_private.item_categories())),
  building_code text not null references campus.buildings (code),
  floor_level int,
  area_id uuid references campus.areas (id),
  location text not null,
  high_value boolean not null,
  state text not null default 'HELD'
    check (state in ('HELD', 'RESERVED', 'RETURNED', 'DISPOSAL_PROPOSED', 'DISPOSED', 'MISSING')),
  received_at timestamptz not null default now(),
  logged_by uuid references campus.profiles (id) on delete set null,
  logged_by_name text not null,
  returned_at timestamptz,
  released_by uuid references campus.profiles (id) on delete set null,
  collector_name text,
  collector_roll text,
  moved_from uuid unique
);
create index desk_items_state_idx on campus.desk_items (state, received_at desc);

create table campus.desk_item_details (
  item_id uuid primary key references campus.desk_items (id) on delete cascade,
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  marks text not null default '' check (char_length(marks) <= 500)
);

create table campus.desk_item_photos (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references campus.desk_items (id) on delete cascade,
  bucket text not null default 'campus-desk-photos',
  storage_path text not null unique,
  position int not null default 0
);
create index desk_item_photos_item_idx on campus.desk_item_photos (item_id, position);

create table campus.finder_receipts (
  item_id uuid primary key references campus.desk_items (id) on delete cascade,
  code text not null unique,
  finder_name text check (char_length(finder_name) <= 80),
  finder_contact text check (char_length(finder_contact) <= 120),
  finder_id uuid references campus.profiles (id) on delete set null
);
create index finder_receipts_finder_idx on campus.finder_receipts (finder_id);

create table campus.item_corrections (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references campus.desk_items (id) on delete cascade,
  changes jsonb not null,
  reason text not null,
  asked_by uuid references campus.profiles (id) on delete set null,
  asked_at timestamptz not null default now(),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REFUSED')),
  decided_by uuid references campus.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_reason text
);
create unique index item_corrections_one_pending on campus.item_corrections (item_id) where status = 'PENDING';

create table campus_private.desk_item_embeddings (
  item_id uuid primary key references campus.desk_items (id) on delete cascade,
  embedding extensions.vector(384) not null
);

-- -----------------------------------------------------------------------------
-- Reading: staff only (finders read their own receipt)
-- -----------------------------------------------------------------------------
alter table campus.desk_items enable row level security;
alter table campus.desk_item_details enable row level security;
alter table campus.desk_item_photos enable row level security;
alter table campus.finder_receipts enable row level security;
alter table campus.item_corrections enable row level security;

create function campus_private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(campus_private.my_role() <> 'STUDENT', false)
$$;

create policy "desk items: staff read" on campus.desk_items
  for select to authenticated using ((select campus_private.is_staff()));
create policy "desk details: staff read" on campus.desk_item_details
  for select to authenticated using ((select campus_private.is_staff()));
create policy "desk photos: staff read" on campus.desk_item_photos
  for select to authenticated using ((select campus_private.is_staff()));
create policy "receipts: finder or reviewer reads" on campus.finder_receipts
  for select to authenticated
  using (finder_id = (select auth.uid()) or (select campus_private.is_reviewer()));
create policy "corrections: asker or reviewer reads" on campus.item_corrections
  for select to authenticated
  using ((asked_by = (select auth.uid()) and (select campus_private.is_staff())) or (select campus_private.is_reviewer()));

revoke all on campus.desk_items, campus.desk_item_details, campus.desk_item_photos,
  campus.finder_receipts, campus.item_corrections from public, anon, authenticated;
grant select on campus.desk_items, campus.desk_item_details, campus.desk_item_photos,
  campus.finder_receipts, campus.item_corrections to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-desk-photos', 'campus-desk-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;
create policy "desk photos: guards upload to own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'campus-desk-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select campus_private.is_guard())
  );
create policy "desk photos: staff view" on storage.objects
  for select to authenticated
  using (bucket_id = 'campus-desk-photos' and (select campus_private.is_staff()));

-- -----------------------------------------------------------------------------
-- Alerts for the new events
-- -----------------------------------------------------------------------------
alter table campus.notifications drop constraint notifications_type_check;
alter table campus.notifications add constraint notifications_type_check check (type in (
  'MATCH_FOUND', 'CLAIM_RECEIVED', 'CLAIM_ACCEPTED', 'CLAIM_REJECTED', 'MESSAGE_RECEIVED',
  'ITEM_AT_DESK', 'ITEM_RETURNED', 'REPORT_EXPIRING', 'REPORT_ARCHIVED',
  'FINDER_RECEIPT', 'REQUEST_UPDATE', 'REVIEW_NEEDED', 'OVERSIGHT'
));

create function campus_private.notify_role(wanted text, kind text, heading text, body text, target_link text) returns void
language sql security definer set search_path = '' as $$
  select campus_private.notify(id, kind, heading, body, target_link)
  from campus.profiles where role = wanted and suspended_at is null
$$;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
-- Checks a building, floor and area belong together and returns the label.
create function campus_private.checked_place(b text, lvl int, area uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  place_kind text;
begin
  select kind into place_kind from campus.buildings where code = b;
  if place_kind is null then perform campus_private.fail('Choose where on campus'); end if;
  if place_kind = 'building' and lvl is null then perform campus_private.fail('Choose a floor'); end if;
  if place_kind <> 'building' and (lvl is not null or area is not null) then
    perform campus_private.fail('That place has no floors');
  end if;
  if lvl is not null and not exists (select 1 from campus.floors where building_code = b and level = lvl) then
    perform campus_private.fail('That floor is not in this building');
  end if;
  if area is not null and not exists (
    select 1 from campus.areas where id = area and building_code = b and level = lvl and active
  ) then
    perform campus_private.fail('That area is not on this floor');
  end if;
  return campus_private.place_label(b, lvl, area);
end;
$$;

-- 32 letters and numbers without 0/O/1/I, from secure random bytes.
create function campus_private.random_code(size int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b.bytes, g) % 32, 1), '' order by g)
  from (select extensions.gen_random_bytes(size) as bytes) b, generate_series(0, size - 1) g
$$;

create function campus_private.is_high_value(item_category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value ? item_category from campus_private.settings where key = 'high_value_categories'), false)
$$;

-- -----------------------------------------------------------------------------
-- Logging an item
-- -----------------------------------------------------------------------------
create function campus.log_desk_item(
  item_title text, item_description text, item_category text, building text,
  floor int default null, area uuid default null, marks text default '', valuable boolean default false,
  finder_name text default null, finder_contact text default null, finder_email text default null,
  photo_paths text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('GUARD');
  label text := campus_private.checked_place(building, floor, area);
  item campus.desk_items%rowtype;
  finder uuid;
  receipt text := campus_private.random_code(8);
begin
  if cardinality(photo_paths) not between 1 and 4 then
    perform campus_private.fail('Add 1 to 4 photos of the item');
  end if;
  if exists (select 1 from unnest(photo_paths) path where path is null or split_part(path, '/', 1) <> uid::text) then
    perform campus_private.fail('Photos must be uploaded from your own account');
  end if;
  insert into campus.desk_items (title, category, building_code, floor_level, area_id, location, high_value, logged_by, logged_by_name)
  values (btrim(item_title), item_category, building, floor, area, label,
    coalesce(valuable, false) or campus_private.is_high_value(item_category),
    uid, (select name from campus.profiles where id = uid))
  returning * into item;
  insert into campus.desk_item_details (item_id, description, marks)
    values (item.id, btrim(item_description), btrim(coalesce(log_desk_item.marks, '')));
  insert into campus.desk_item_photos (item_id, storage_path, position)
    select item.id, path, n from unnest(photo_paths) with ordinality as photos(path, n);
  select id into finder from campus.profiles where lower(email) = lower(btrim(finder_email)) limit 1;
  insert into campus.finder_receipts (item_id, code, finder_name, finder_contact, finder_id)
    values (item.id, receipt, nullif(btrim(log_desk_item.finder_name), ''), nullif(btrim(log_desk_item.finder_contact), ''), finder);
  if finder is not null then
    perform campus_private.notify(finder, 'FINDER_RECEIPT', 'Thanks for handing in an item',
      format('The guard desk logged it. Your receipt code is %s.', receipt), '/receipts');
  end if;
  perform campus_private.record_event('ITEM_LOGGED', 'ITEM', item.id, null, null, jsonb_build_object(
    'tag', item.tag, 'title', item.title, 'category', item.category, 'location', item.location,
    'high_value', item.high_value, 'photos', cardinality(photo_paths)));
  return jsonb_build_object('item_id', item.id, 'tag', item.tag, 'receipt', receipt,
    'high_value', item.high_value, 'finder_linked', finder is not null);
end;
$$;

-- Anyone holding a receipt can check the item was logged.
create function campus.check_receipt(receipt text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('category', i.category, 'logged_at', i.received_at,
    'status', case when i.state = 'RETURNED' then 'Returned' when i.state = 'DISPOSED' then 'Closed' else 'Held' end)
  from campus.finder_receipts r join campus.desk_items i on i.id = r.item_id
  where r.code = upper(btrim(receipt))
$$;

create function campus.set_high_value(for_item uuid, valuable boolean, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(set_high_value.reason);
  item campus.desk_items%rowtype;
begin
  if valuable then perform campus_private.require_role('GUARD', 'ADMIN', 'PRINCIPAL');
  else perform campus_private.require_role('PRINCIPAL'); end if;
  select * into item from campus.desk_items where id = for_item for update;
  if not found then perform campus_private.fail('Item not found'); end if;
  if item.state not in ('HELD', 'MISSING') then perform campus_private.fail('This item is already being released or closed'); end if;
  if item.high_value = valuable then return; end if;
  update campus.desk_items set high_value = valuable where id = item.id;
  perform campus_private.record_event('HIGH_VALUE_CHANGED', 'ITEM', item.id, why,
    jsonb_build_object('high_value', item.high_value), jsonb_build_object('high_value', valuable));
end;
$$;

-- -----------------------------------------------------------------------------
-- Corrections: a guard asks, an admin decides
-- -----------------------------------------------------------------------------
create function campus.ask_correction(for_item uuid, changes jsonb, reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('GUARD');
  why text := campus_private.clean_reason(ask_correction.reason);
  allowed constant text[] := array['title', 'description', 'marks', 'category', 'building_code', 'floor_level', 'area_id'];
  item campus.desk_items%rowtype;
  new_id uuid;
begin
  select * into item from campus.desk_items where id = for_item for update;
  if not found then perform campus_private.fail('Item not found'); end if;
  if item.state <> 'HELD' then perform campus_private.fail('Only items held at the desk can be corrected'); end if;
  if jsonb_typeof(ask_correction.changes) is distinct from 'object' or ask_correction.changes = '{}'::jsonb
     or exists (select 1 from jsonb_object_keys(ask_correction.changes) k where k <> all (allowed)) then
    perform campus_private.fail('Choose what to correct');
  end if;
  if exists (select 1 from campus.item_corrections c where c.item_id = item.id and c.status = 'PENDING') then
    perform campus_private.fail('A correction for this item is already waiting');
  end if;
  insert into campus.item_corrections (item_id, changes, reason, asked_by)
    values (item.id, ask_correction.changes, why, uid) returning id into new_id;
  perform campus_private.record_event('CORRECTION_ASKED', 'ITEM', item.id, why, null, ask_correction.changes);
  perform campus_private.notify_role('ADMIN', 'REVIEW_NEEDED', 'Correction to review',
    format('A guard asked to correct item %s.', item.tag), '/admin');
  return new_id;
end;
$$;

create function campus.decide_correction(correction uuid, approve boolean, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN');
  why text := campus_private.clean_reason(decide_correction.reason);
  c campus.item_corrections%rowtype;
  item campus.desk_items%rowtype;
  d campus.desk_item_details%rowtype;
  before_values jsonb;
  place_changed boolean;
  label text;
begin
  select * into c from campus.item_corrections where id = correction for update;
  if not found or c.status <> 'PENDING' then perform campus_private.fail('This correction was already decided'); end if;
  if c.asked_by = uid then perform campus_private.fail('Someone else must decide your own correction'); end if;
  if approve then
    select * into item from campus.desk_items where id = c.item_id for update;
    if item.state <> 'HELD' then perform campus_private.fail('Only items held at the desk can be corrected'); end if;
    select * into d from campus.desk_item_details where item_id = item.id;
    select jsonb_object_agg(k, (to_jsonb(item) || to_jsonb(d)) -> k) into before_values from jsonb_object_keys(c.changes) k;
    place_changed := c.changes ?| array['building_code', 'floor_level', 'area_id'];
    item := jsonb_populate_record(item, c.changes - 'description' - 'marks');
    d := jsonb_populate_record(d, c.changes);
    label := case when place_changed
      then campus_private.checked_place(item.building_code, item.floor_level, item.area_id) else item.location end;
    update campus.desk_items set title = item.title, category = item.category, building_code = item.building_code,
      floor_level = item.floor_level, area_id = item.area_id, location = label,
      high_value = high_value or campus_private.is_high_value(item.category)
      where id = item.id;
    update campus.desk_item_details set description = d.description, marks = d.marks where item_id = item.id;
    -- The meaning vector is rebuilt from the corrected text.
    delete from campus_private.desk_item_embeddings where item_id = item.id;
  end if;
  update campus.item_corrections set status = case when approve then 'APPROVED' else 'REFUSED' end,
    decided_by = uid, decided_at = now(), decision_reason = why where id = c.id;
  perform campus_private.record_event(case when approve then 'CORRECTION_APPROVED' else 'CORRECTION_REFUSED' end,
    'ITEM', c.item_id, why, before_values, c.changes);
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.is_staff()', 'campus_private.notify_role(text,text,text,text,text)',
    'campus_private.checked_place(text,int,uuid)', 'campus_private.random_code(int)',
    'campus_private.is_high_value(text)',
    'campus.log_desk_item(text,text,text,text,int,uuid,text,boolean,text,text,text,text[])',
    'campus.check_receipt(text)', 'campus.set_high_value(uuid,boolean,text)',
    'campus.ask_correction(uuid,jsonb,text)', 'campus.decide_correction(uuid,boolean,text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus_private.is_staff() to authenticated;
grant execute on function campus.log_desk_item(text,text,text,text,int,uuid,text,boolean,text,text,text,text[]) to authenticated;
grant execute on function campus.check_receipt(text) to anon, authenticated;
grant execute on function campus.set_high_value(uuid, boolean, text) to authenticated;
grant execute on function campus.ask_correction(uuid, jsonb, text) to authenticated;
grant execute on function campus.decide_correction(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Apply the migration and run the tests**

Run: `npx supabase migration up` then `npx tsx --test supabase/tests/custody.test.ts`
Expected: `pass 7`, `fail 0`

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "Add desk items, finder receipts and corrections"
```

---

### Task 3: Private requests, matching and chat

**Files:**
- Create: `supabase/migrations/20261224103000_requests.sql`
- Modify: `supabase/tests/custody.test.ts`, `supabase/tests/support.ts`

**Interfaces:**
- Consumes: `desk_items` and helpers from Task 2; `start_questions` posts from `question_sets`
- Produces: `campus.service_submit_request(student, details, vec) jsonb` returning `request_id, state` (service role only), `service_items_to_embed(most)`, `service_store_desk_embedding(for_item, vec) int`; `my_requests()`, `send_request_message(for_request, body)`, `review_queue(show_closed)`, `open_case(for_request) jsonb`, `add_note`, `link_item`, `rule_out_item`
- Produces, private: `has_opened(uuid)`, `owns_request(uuid)`, `tell_student(requests, text)`, `start_questions(uuid)`

- [ ] **Step 1: Write the failing tests**

In `tidy`, put the first line before the `desk_items` line and the second right after the first:

```ts
  await sql`delete from campus.requests where student_id = any(${users})`;
  await sql`delete from campus.requests where item_id in (select id from campus.desk_items where logged_by = any(${users}))`;
```

Append to `supabase/tests/custody.test.ts`:

```ts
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
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx tsx --test supabase/tests/custody.test.ts`
Expected: the new tests FAIL (`service_submit_request` does not exist)

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261224103000_requests.sql`:

```sql
-- =============================================================================
-- A student's private request: matching, automatic closing, and the chat.
-- Students never read these tables directly, except the messages of their own
-- request. my_requests()/my_request() leave out everything about the item.
-- =============================================================================
create table campus.requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references campus.profiles (id) on delete set null,
  student_name text not null,
  roll_number text not null check (char_length(btrim(roll_number)) between 1 and 40),
  contact_number text not null check (char_length(btrim(contact_number)) between 5 and 40),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  category text not null check (category = any (campus_private.item_categories())),
  building_code text not null references campus.buildings (code),
  floor_level int,
  area_id uuid references campus.areas (id),
  location text not null,
  lost_on date not null,
  state text not null check (state in ('NOT_AT_DESK', 'QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW',
    'APPROVED', 'COLLECTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')),
  question_step int not null default 0,
  item_id uuid references campus.desk_items (id),
  principal_because text,
  watch_until timestamptz not null,
  collect_by timestamptz,
  closed_at timestamptz,
  close_reason text,
  appealed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_student_idx on campus.requests (student_id, created_at desc);
create index requests_state_idx on campus.requests (state, updated_at);
-- An item can only ever be promised or given to one request.
create unique index requests_one_per_item on campus.requests (item_id) where state in ('APPROVED', 'COLLECTED');

create table campus.request_matches (
  request_id uuid not null references campus.requests (id) on delete cascade,
  item_id uuid not null references campus.desk_items (id) on delete cascade,
  strength real,
  source text not null default 'AUTO' check (source in ('AUTO', 'STAFF')),
  state text not null default 'SUGGESTED' check (state in ('SUGGESTED', 'CHOSEN', 'RULED_OUT')),
  primary key (request_id, item_id)
);
create index request_matches_item_idx on campus.request_matches (item_id);

create table campus.request_messages (
  id bigint generated always as identity primary key,
  request_id uuid not null references campus.requests (id) on delete cascade,
  sender_kind text not null check (sender_kind in ('ASSISTANT', 'STUDENT', 'ADMIN', 'PRINCIPAL')),
  sender_id uuid references campus.profiles (id) on delete set null,
  sender_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index request_messages_request_idx on campus.request_messages (request_id, id);

create table campus.request_notes (
  id bigint generated always as identity primary key,
  request_id uuid not null references campus.requests (id) on delete cascade,
  author_id uuid references campus.profiles (id) on delete set null,
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index request_notes_request_idx on campus.request_notes (request_id, id);

create table campus.question_sets (
  category text not null check (category = any (campus_private.item_categories())),
  step int not null,
  prompt text not null,
  primary key (category, step)
);

create table campus_private.request_embeddings (
  request_id uuid primary key references campus.requests (id) on delete cascade,
  embedding extensions.vector(384) not null
);

insert into campus.question_sets (category, step, prompt) values
  ('Electronics', 1, 'What brand, model and colour is it?'),
  ('Electronics', 2, 'What is on the lock screen or home screen? If it has no screen, describe any marks on it.'),
  ('Electronics', 3, 'What case, cover, stickers, scratches or accessories does it have?'),
  ('Electronics', 4, 'What can you show to prove it is yours, such as a bill, serial number or IMEI?'),
  ('Wallets', 1, 'What colour, material and brand is it?'),
  ('Wallets', 2, 'Which cards or papers are inside? Don''t share full card numbers.'),
  ('Wallets', 3, 'Roughly how much cash was in it, and is there anything unusual inside?'),
  ('ID Cards', 1, 'What kind of card is it, and which name is printed on it?'),
  ('ID Cards', 2, 'What are the last three characters of the number on it?'),
  ('ID Cards', 3, 'What holder, lanyard or marks does it have?'),
  ('Keys', 1, 'How many keys are there, and what are they for?'),
  ('Keys', 2, 'Describe the keychain or tag.'),
  ('Keys', 3, 'Is there any brand name or number on the keys?'),
  ('Books', 1, 'What are the title, author and edition?'),
  ('Books', 2, 'What name, notes or stamps are written inside?'),
  ('Books', 3, 'What was kept between the pages, and is any part damaged?'),
  ('Study Material', 1, 'Which subject is it for, and what does the cover look like?'),
  ('Study Material', 2, 'What name, roll number or notes are written on it?'),
  ('Study Material', 3, 'What is on the last page you used?'),
  ('Stationery', 1, 'What are its brand and colour?'),
  ('Stationery', 2, 'What marks, name or damage does it have?'),
  ('Stationery', 3, 'If it is a case or pouch, what is inside?'),
  ('Bags', 1, 'What are its brand, colour and size?'),
  ('Bags', 2, 'List what is inside, in as much detail as you can.'),
  ('Bags', 3, 'What tags, keychains, tears or stains does it have?'),
  ('Clothing', 1, 'What are its brand, size and colour?'),
  ('Clothing', 2, 'What print, logo, stain or damage does it have?'),
  ('Clothing', 3, 'Was anything in the pockets?'),
  ('Accessories', 1, 'What are its brand, material and colour?'),
  ('Accessories', 2, 'What engraving, scratches or damage does it have?'),
  ('Accessories', 3, 'What can you show to prove it is yours, such as an old photo or a bill?'),
  ('Other', 1, 'Describe its brand, colour and size.'),
  ('Other', 2, 'What marks, damage or writing does it have?'),
  ('Other', 3, 'What can you show to prove it is yours?');

-- -----------------------------------------------------------------------------
-- Reading. A reviewer must open a case (which is logged) before its contents
-- become readable to them.
-- -----------------------------------------------------------------------------
create function campus_private.has_opened(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select campus_private.is_reviewer() and exists (
    select 1 from campus.audit_events
    where actor_id = (select auth.uid()) and action = 'CASE_OPENED' and target_id = target
  )
$$;
create function campus_private.owns_request(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.requests where id = target and student_id = (select auth.uid()))
$$;

alter table campus.requests enable row level security;
alter table campus.request_matches enable row level security;
alter table campus.request_messages enable row level security;
alter table campus.request_notes enable row level security;
alter table campus.question_sets enable row level security;

create policy "requests: opened by a reviewer" on campus.requests
  for select to authenticated using (campus_private.has_opened(id));
create policy "matches: opened by a reviewer" on campus.request_matches
  for select to authenticated using (campus_private.has_opened(request_id));
create policy "messages: own request, or opened by a reviewer" on campus.request_messages
  for select to authenticated
  using (campus_private.owns_request(request_id) or campus_private.has_opened(request_id));
create policy "notes: opened by a reviewer" on campus.request_notes
  for select to authenticated using (campus_private.has_opened(request_id));

revoke all on campus.requests, campus.request_matches, campus.request_messages, campus.request_notes,
  campus.question_sets from public, anon, authenticated;
grant select on campus.requests, campus.request_matches, campus.request_messages, campus.request_notes to authenticated;
alter publication supabase_realtime add table campus.request_messages;

-- -----------------------------------------------------------------------------
-- Matching
-- -----------------------------------------------------------------------------
create or replace function campus_private.has_live_request(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.requests where student_id = who
    and state in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED'))
$$;

create function campus_private.tell_student(r campus.requests, body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if r.student_id is not null then
    perform campus_private.notify(r.student_id, 'REQUEST_UPDATE', 'Update on your request', body, format('/requests/%s', r.id));
  end if;
end;
$$;

-- How well an item fits a request; null when it can't be the same thing.
create function campus_private.match_strength(r campus.requests, i campus.desk_items) returns real
language sql stable security definer set search_path = '' as $$
  with score as (
    select 1 - (ie.embedding operator(extensions.<=>) re.embedding)
      + case when i.building_code = r.building_code then 0.03 else 0 end
      + case when i.received_at::date - r.lost_on <= 14 then 0.02 else 0 end as strength
    from campus_private.desk_item_embeddings ie, campus_private.request_embeddings re
    where ie.item_id = i.id and re.request_id = r.id
  )
  select strength::real from score
  where i.state = 'HELD'
    and (i.received_at at time zone 'Asia/Kolkata')::date >= r.lost_on
    and strength >= coalesce((select (value #>> '{}')::float from campus_private.settings where key = 'match_threshold'), 0.83)
      + case when i.category = r.category then 0 else 0.03 end
$$;

create function campus_private.start_questions(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
begin
  update campus.requests set state = 'QUESTIONS', question_step = 1, closed_at = null, updated_at = now()
    where id = target returning * into r;
  insert into campus.request_messages (request_id, sender_kind, sender_name, body)
    select r.id, 'ASSISTANT', 'Assistant', prompt from campus.question_sets where category = r.category and step = 1;
  perform campus_private.tell_student(r, 'Verification has started. Answer a few questions about your item.');
  perform campus_private.record_event('VERIFICATION_STARTED', 'REQUEST', r.id);
end;
$$;

-- Called by the submit-request Edge Function with the vector already computed,
-- so a request is saved and matched together or not at all.
create function campus.service_submit_request(student uuid, details jsonb, vec extensions.vector(384)) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who campus.profiles%rowtype;
  r campus.requests%rowtype;
  lost date;
begin
  select * into who from campus.profiles where id = student for update;
  if not found or who.role <> 'STUDENT' or who.suspended_at is not null then
    raise exception 'Only active student accounts can send a request' using errcode = '42501';
  end if;
  if (select count(*) from campus.requests where student_id = who.id
        and state in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED'))
      >= campus_private.setting_int('max_live_requests', 3) then
    perform campus_private.fail('You have too many open requests. Finish or withdraw one first');
  end if;
  if (select count(*) from campus.requests where student_id = who.id and created_at > now() - interval '7 days')
      >= campus_private.setting_int('max_weekly_requests', 5) then
    perform campus_private.fail('You''ve reached this week''s limit of requests. Try again later');
  end if;
  lost := (details ->> 'lost_on')::date;
  if lost is null or lost > (now() at time zone 'Asia/Kolkata')::date then
    perform campus_private.fail('Choose the day you lost it');
  end if;

  insert into campus.requests (student_id, student_name, roll_number, contact_number, title, description, category,
    building_code, floor_level, area_id, location, lost_on, state, watch_until)
  values (who.id, who.name, btrim(details ->> 'roll_number'), btrim(details ->> 'contact_number'),
    btrim(details ->> 'title'), btrim(details ->> 'description'), details ->> 'category',
    details ->> 'building_code', (details ->> 'floor_level')::int, (details ->> 'area_id')::uuid,
    campus_private.checked_place(details ->> 'building_code', (details ->> 'floor_level')::int, (details ->> 'area_id')::uuid),
    lost, 'NOT_AT_DESK', now() + make_interval(days => campus_private.setting_int('watch_days', 60)))
  returning * into r;
  insert into campus_private.request_embeddings values (r.id, vec);
  insert into campus.request_matches (request_id, item_id, strength)
    select r.id, m.id, m.strength from (
      select i.id, campus_private.match_strength(r, i) as strength from campus.desk_items i where i.state = 'HELD'
    ) m where m.strength is not null order by m.strength desc limit 5;
  if found then
    perform campus_private.start_questions(r.id);
    return jsonb_build_object('request_id', r.id, 'state', 'QUESTIONS');
  end if;
  update campus.requests set closed_at = now() where id = r.id;
  return jsonb_build_object('request_id', r.id, 'state', 'NOT_AT_DESK');
end;
$$;

-- Items still waiting for a meaning vector, oldest first.
create function campus.service_items_to_embed(most int default 10) returns table (id uuid, body text)
language sql stable security definer set search_path = '' as $$
  select i.id, concat_ws('. ', i.title, i.category, d.description)
  from campus.desk_items i join campus.desk_item_details d on d.item_id = i.id
  where i.state = 'HELD' and not exists (select 1 from campus_private.desk_item_embeddings e where e.item_id = i.id)
  order by i.received_at limit least(greatest(most, 1), 20)
$$;

-- Stores an item's vector and reopens requests that were closed for lack of a match.
create function campus.service_store_desk_embedding(for_item uuid, vec extensions.vector(384)) returns int
language plpgsql security definer set search_path = '' as $$
declare
  item campus.desk_items%rowtype;
  r campus.requests%rowtype;
  strength real;
  reopened int := 0;
begin
  select * into item from campus.desk_items where id = for_item;
  if not found then return 0; end if;
  insert into campus_private.desk_item_embeddings values (item.id, vec)
    on conflict (item_id) do update set embedding = excluded.embedding;
  for r in
    select * from campus.requests
    where (state = 'NOT_AT_DESK' and watch_until > now()) or state in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW')
    order by created_at for update
  loop
    strength := campus_private.match_strength(r, item);
    continue when strength is null;
    insert into campus.request_matches (request_id, item_id, strength) values (r.id, item.id, strength)
      on conflict do nothing;
    if r.state = 'NOT_AT_DESK' then
      perform campus_private.start_questions(r.id);
      reopened := reopened + 1;
    end if;
  end loop;
  return reopened;
end;
$$;

-- -----------------------------------------------------------------------------
-- The student's view and the chat
-- -----------------------------------------------------------------------------
create function campus.my_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'title', r.title, 'category', r.category, 'location', r.location, 'lost_on', r.lost_on,
    'created_at', r.created_at,
    'state', case when r.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW') then 'BEING_CHECKED' else r.state end
  ) order by r.created_at desc), '[]'::jsonb)
  from campus.requests r where r.student_id = (select auth.uid())
$$;

create function campus.send_request_message(for_request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  me text := campus_private.my_role();
  r campus.requests%rowtype;
  next_question text;
begin
  select * into r from campus.requests where id = for_request for update;
  if not found or not (
    r.student_id = uid
    or (me in ('ADMIN', 'PRINCIPAL') and campus_private.has_opened(r.id))
  ) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if r.student_id = uid then
    if r.state not in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW') then perform campus_private.fail('This chat is closed'); end if;
  elsif not ((me = 'ADMIN' and r.state = 'ADMIN_REVIEW') or (me = 'PRINCIPAL' and r.state = 'PRINCIPAL_REVIEW')) then
    perform campus_private.fail('This case isn''t with you');
  end if;
  insert into campus.request_messages (request_id, sender_kind, sender_id, sender_name, body)
    select r.id, case when r.student_id = uid then 'STUDENT' else me end, uid, name, btrim(send_request_message.body)
    from campus.profiles where id = uid;

  if r.student_id <> uid then
    if not exists (select 1 from campus.notifications n where n.recipient_id = r.student_id and n.type = 'MESSAGE_RECEIVED'
                   and n.link = format('/requests/%s', r.id) and n.read_at is null) then
      perform campus_private.notify(r.student_id, 'MESSAGE_RECEIVED', 'New message', 'The college replied to your request.',
        format('/requests/%s', r.id));
    end if;
  elsif r.state = 'QUESTIONS' then
    select prompt into next_question from campus.question_sets where category = r.category and step = r.question_step + 1;
    if next_question is null then
      update campus.requests set state = 'ADMIN_REVIEW', updated_at = now() where id = r.id;
      next_question := 'Thank you. A college admin will check your answers and may ask more questions here.';
      perform campus_private.notify_role('ADMIN', 'REVIEW_NEEDED', 'Request to review',
        'A student has answered the verification questions.', format('/admin/cases/%s', r.id));
      perform campus_private.record_event('SENT_TO_ADMIN', 'REQUEST', r.id);
    else
      update campus.requests set question_step = question_step + 1, updated_at = now() where id = r.id;
    end if;
    insert into campus.request_messages (request_id, sender_kind, sender_name, body)
      values (r.id, 'ASSISTANT', 'Assistant', next_question);
  end if;
end;
$$;

-- What a reviewer may see before opening a case.
create function campus.review_queue(show_closed boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  return coalesce((select jsonb_agg(row_data order by updated_at) from (
    select r.updated_at, jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category, 'location', r.location,
      'lost_on', r.lost_on, 'state', r.state, 'principal_because', r.principal_because, 'appealed', r.appealed_at is not null,
      'updated_at', r.updated_at) as row_data
    from campus.requests r
    where (show_closed and r.state = 'NOT_AT_DESK')
       or (not show_closed and r.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED'))
    order by r.updated_at limit 200) q), '[]'::jsonb);
end;
$$;

create function campus.open_case(for_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  select * into r from campus.requests where id = for_request;
  if not found then perform campus_private.fail('Request not found'); end if;
  perform campus_private.record_event('CASE_OPENED', 'REQUEST', r.id);
  return jsonb_build_object(
    'request', to_jsonb(r),
    'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from campus.request_messages m where m.request_id = r.id), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.id) from campus.request_notes n where n.request_id = r.id), '[]'),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('state', m.state, 'source', m.source, 'strength', m.strength,
        'item', to_jsonb(i), 'description', d.description, 'marks', d.marks,
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
                   from campus.desk_item_photos p where p.item_id = i.id)) order by m.strength desc nulls last)
      from campus.request_matches m join campus.desk_items i on i.id = m.item_id
      join campus.desk_item_details d on d.item_id = i.id where m.request_id = r.id), '[]'));
end;
$$;

create function campus.add_note(for_request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN', 'PRINCIPAL');
begin
  if not campus_private.has_opened(for_request) then perform campus_private.fail('Open the case first'); end if;
  insert into campus.request_notes (request_id, author_id, author_name, body)
    select for_request, uid, name, btrim(add_note.body) from campus.profiles where id = uid;
end;
$$;

-- An admin links an item by hand when the automatic match missed it.
create function campus.link_item(for_request uuid, for_item uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(link_item.reason);
  r campus.requests%rowtype;
begin
  perform campus_private.require_role('ADMIN');
  select * into r from campus.requests where id = for_request for update;
  if not found or r.state not in ('NOT_AT_DESK', 'ADMIN_REVIEW') then
    perform campus_private.fail('An item can''t be linked to this request now');
  end if;
  if not campus_private.has_opened(r.id) then perform campus_private.fail('Open the case first'); end if;
  if not exists (select 1 from campus.desk_items where id = for_item and state = 'HELD') then
    perform campus_private.fail('Only items held at the desk can be linked');
  end if;
  insert into campus.request_matches (request_id, item_id, source) values (r.id, for_item, 'STAFF')
    on conflict (request_id, item_id) do update set state = 'SUGGESTED';
  perform campus_private.record_event('ITEM_LINKED', 'REQUEST', r.id, why, null, jsonb_build_object('item_id', for_item));
  if r.state = 'NOT_AT_DESK' then perform campus_private.start_questions(r.id); end if;
end;
$$;

create function campus.rule_out_item(for_request uuid, for_item uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(rule_out_item.reason);
begin
  perform campus_private.require_role('ADMIN');
  if not campus_private.has_opened(for_request) then perform campus_private.fail('Open the case first'); end if;
  perform 1 from campus.requests where id = for_request and state = 'ADMIN_REVIEW' for update;
  if not found then perform campus_private.fail('This case isn''t with you'); end if;
  update campus.request_matches set state = 'RULED_OUT' where request_id = for_request and item_id = for_item;
  if not found then perform campus_private.fail('That item isn''t linked to this request'); end if;
  perform campus_private.record_event('ITEM_RULED_OUT', 'REQUEST', for_request, why, null, jsonb_build_object('item_id', for_item));
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.has_opened(uuid)', 'campus_private.owns_request(uuid)',
    'campus_private.tell_student(campus.requests,text)',
    'campus_private.match_strength(campus.requests,campus.desk_items)', 'campus_private.start_questions(uuid)',
    'campus.service_submit_request(uuid,jsonb,extensions.vector)', 'campus.service_items_to_embed(int)',
    'campus.service_store_desk_embedding(uuid,extensions.vector)',
    'campus.my_requests()', 'campus.send_request_message(uuid,text)', 'campus.review_queue(boolean)',
    'campus.open_case(uuid)', 'campus.add_note(uuid,text)', 'campus.link_item(uuid,uuid,text)',
    'campus.rule_out_item(uuid,uuid,text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus_private.has_opened(uuid), campus_private.owns_request(uuid) to authenticated;
grant execute on function campus.service_submit_request(uuid, jsonb, extensions.vector),
  campus.service_items_to_embed(int), campus.service_store_desk_embedding(uuid, extensions.vector) to service_role;
grant execute on function campus.my_requests(), campus.send_request_message(uuid, text), campus.review_queue(boolean),
  campus.open_case(uuid), campus.add_note(uuid, text), campus.link_item(uuid, uuid, text),
  campus.rule_out_item(uuid, uuid, text) to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Apply the migration and run the tests**

Run: `npx supabase migration up` then `npx tsx --test supabase/tests/custody.test.ts`
Expected: `pass 14`, `fail 0`

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "Add private requests with matching and chat"
```

---

### Task 4: Decisions, appeals and handover

**Files:**
- Create: `supabase/migrations/20261224104000_review_and_release.sql`
- Modify: `supabase/tests/custody.test.ts`

**Interfaces:**
- Consumes: `requests`, `has_opened`, `tell_student` from Task 3; `random_code`, `notify_role` from Task 2
- Produces: `campus.admin_decide(for_request, action, for_item, reason) text` with `APPROVE`, `REJECT` or `ESCALATE`; `principal_decide(...)` with `APPROVE`, `REJECT` or `SEND_BACK`; `revoke_approval`, `my_request(for_request) jsonb`, `withdraw_request`, `appeal_request`, `lookup_release(item_tag, pickup_code) jsonb`, `complete_release(item_tag, pickup_code, id_checked, device_unlocked, device_note) jsonb`, `reissue_code`
- Produces, private: `close_request(target, new_state, why)`
- A wrong code returns `{"ok": false, "message": ...}` instead of an error, because an error would undo the count of attempts

- [ ] **Step 1: Write the failing tests**

Append to `supabase/tests/custody.test.ts`:

```ts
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
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx tsx --test supabase/tests/custody.test.ts`
Expected: the new tests FAIL (`my_request` does not exist)

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261224104000_review_and_release.sql`:

```sql
-- =============================================================================
-- Decisions and handover. An admin decides first; the principal also decides
-- high-value items, disputes, escalations and appeals. A guard can release an
-- item only with the student's code.
-- =============================================================================
create table campus.decisions (
  id bigint generated always as identity primary key,
  request_id uuid not null references campus.requests (id) on delete cascade,
  item_id uuid references campus.desk_items (id),
  decided_by uuid references campus.profiles (id) on delete set null,
  decider_name text not null,
  level text not null check (level in ('ADMIN', 'PRINCIPAL')),
  outcome text not null check (outcome in ('APPROVED', 'REJECTED', 'ESCALATED', 'SENT_BACK', 'REVOKED')),
  reason text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index decisions_request_idx on campus.decisions (request_id, id);

create table campus.request_codes (
  request_id uuid primary key references campus.requests (id) on delete cascade,
  code text not null,
  wrong_attempts int not null default 0,
  locked_at timestamptz
);

alter table campus.decisions enable row level security;
alter table campus.request_codes enable row level security;
create policy "decisions: opened by a reviewer" on campus.decisions
  for select to authenticated using (campus_private.has_opened(request_id));
create policy "request codes: the student" on campus.request_codes
  for select to authenticated using (campus_private.owns_request(request_id));
revoke all on campus.decisions, campus.request_codes from public, anon, authenticated;
grant select on campus.decisions, campus.request_codes to authenticated;

-- -----------------------------------------------------------------------------
-- Shared steps
-- -----------------------------------------------------------------------------
create function campus_private.add_decision(r campus.requests, item uuid, decision_level text, result text, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into campus.decisions (request_id, item_id, decided_by, decider_name, level, outcome, reason)
    select r.id, item, p.id, p.name, decision_level, result, why from campus.profiles p where p.id = (select auth.uid());
  perform campus_private.record_event('DECISION_' || result, 'REQUEST', r.id, why,
    jsonb_build_object('state', r.state), jsonb_build_object('level', decision_level, 'item_id', item));
end;
$$;

-- Ends a request and frees its item if one was reserved for it.
create function campus_private.close_request(target uuid, new_state text, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
begin
  select * into r from campus.requests where id = target for update;
  if r.state = 'APPROVED' then
    update campus.desk_items set state = 'HELD' where id = r.item_id and state = 'RESERVED';
  end if;
  delete from campus.request_codes where request_id = r.id;
  update campus.requests set state = new_state, close_reason = why, closed_at = now(), collect_by = null, updated_at = now()
    where id = r.id;
end;
$$;

create or replace function campus_private.close_requests_of(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  for target in select id from campus.requests where student_id = who
    and state in ('NOT_AT_DESK', 'QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED')
  loop
    perform campus_private.close_request(target, 'WITHDRAWN', 'Account suspended.');
  end loop;
end;
$$;

-- Locks and checks the item a reviewer wants to release.
create function campus_private.releasable_item(r campus.requests, target uuid) returns campus.desk_items
language plpgsql security definer set search_path = '' as $$
declare
  item campus.desk_items%rowtype;
begin
  if target is null then perform campus_private.fail('Choose the matching item'); end if;
  select * into item from campus.desk_items where id = target for update;
  if not found or not exists (select 1 from campus.request_matches m
      where m.request_id = r.id and m.item_id = target and m.state <> 'RULED_OUT') then
    perform campus_private.fail('That item isn''t linked to this request');
  end if;
  if item.state <> 'HELD' then perform campus_private.fail('That item is no longer available'); end if;
  if item.logged_by = (select auth.uid()) then
    perform campus_private.fail('You logged this item, so someone else must approve it');
  end if;
  return item;
end;
$$;

create function campus_private.approve_request(r campus.requests, item campus.desk_items) returns void
language plpgsql security definer set search_path = '' as $$
declare
  days int := campus_private.setting_int('collect_days', 14);
begin
  update campus.request_matches set state = 'CHOSEN' where request_id = r.id and item_id = item.id;
  update campus.desk_items set state = 'RESERVED' where id = item.id;
  update campus.requests set state = 'APPROVED', item_id = item.id, principal_because = null,
    collect_by = now() + make_interval(days => days), closed_at = null, close_reason = null, updated_at = now()
    where id = r.id;
  insert into campus.request_codes (request_id, code) values (r.id, campus_private.random_code(6))
    on conflict (request_id) do update set code = excluded.code, wrong_attempts = 0, locked_at = null;
  perform campus_private.tell_student(r,
    format('Approved. Collect your item from the guard desk within %s days. Bring your college ID and pickup code.', days));
end;
$$;

create function campus_private.send_to_principal(r campus.requests, item uuid, because text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update campus.requests set state = 'PRINCIPAL_REVIEW', item_id = item, principal_because = because,
    closed_at = null, close_reason = null, updated_at = now() where id = r.id;
  perform campus_private.notify_role('PRINCIPAL', 'REVIEW_NEEDED', 'Case for your decision', because,
    format('/principal/cases/%s', r.id));
end;
$$;

-- -----------------------------------------------------------------------------
-- Admin and principal decisions
-- -----------------------------------------------------------------------------
create function campus.admin_decide(for_request uuid, action text, for_item uuid, reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(admin_decide.reason);
  r campus.requests%rowtype;
  item campus.desk_items%rowtype;
  because text;
begin
  perform campus_private.require_role('ADMIN');
  select * into r from campus.requests where id = for_request for update;
  if not found or r.state <> 'ADMIN_REVIEW' then perform campus_private.fail('This case was already decided or isn''t with you'); end if;
  if not campus_private.has_opened(r.id) then perform campus_private.fail('Open the case first'); end if;

  if action = 'REJECT' then
    perform campus_private.add_decision(r, null, 'ADMIN', 'REJECTED', why);
    perform campus_private.close_request(r.id, 'REJECTED', why);
    perform campus_private.tell_student(r, 'Your request was not approved. Open it to see the reason.');
    return 'REJECTED';
  elsif action = 'ESCALATE' then
    if for_item is not null then item := campus_private.releasable_item(r, for_item); end if;
    perform campus_private.add_decision(r, for_item, 'ADMIN', 'ESCALATED', why);
    perform campus_private.send_to_principal(r, for_item, 'An admin asked for your decision');
    return 'PRINCIPAL_REVIEW';
  elsif action is distinct from 'APPROVE' then
    perform campus_private.fail('Choose approve, reject or escalate');
  end if;

  item := campus_private.releasable_item(r, for_item);
  because := case
    when item.high_value then 'High-value item'
    when exists (
      select 1 from campus.request_matches m join campus.requests other on other.id = m.request_id
      where m.item_id = item.id and m.request_id <> r.id and m.state <> 'RULED_OUT'
        and other.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW')
    ) then 'More than one student may own this item'
  end;
  perform campus_private.add_decision(r, item.id, 'ADMIN', 'APPROVED', why);
  if because is not null then
    perform campus_private.send_to_principal(r, item.id, because);
    return 'PRINCIPAL_REVIEW';
  end if;
  perform campus_private.approve_request(r, item);
  return 'APPROVED';
end;
$$;

create function campus.principal_decide(for_request uuid, action text, for_item uuid, reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('PRINCIPAL');
  why text := campus_private.clean_reason(principal_decide.reason);
  r campus.requests%rowtype;
  item campus.desk_items%rowtype;
begin
  select * into r from campus.requests where id = for_request for update;
  if not found or r.state <> 'PRINCIPAL_REVIEW' then perform campus_private.fail('This case was already decided or isn''t with you'); end if;
  if not campus_private.has_opened(r.id) then perform campus_private.fail('Open the case first'); end if;
  if exists (select 1 from campus.decisions d where d.request_id = r.id and d.decided_by = uid and d.level = 'ADMIN') then
    perform campus_private.fail('You reviewed this case as an admin, so someone else must decide it');
  end if;

  if action = 'REJECT' then
    perform campus_private.add_decision(r, null, 'PRINCIPAL', 'REJECTED', why);
    perform campus_private.close_request(r.id, 'REJECTED', why);
    perform campus_private.tell_student(r, 'Your request was not approved. Open it to see the reason.');
    return 'REJECTED';
  elsif action = 'SEND_BACK' then
    perform campus_private.add_decision(r, null, 'PRINCIPAL', 'SENT_BACK', why);
    update campus.requests set state = 'ADMIN_REVIEW', item_id = null, principal_because = null, updated_at = now() where id = r.id;
    perform campus_private.notify_role('ADMIN', 'REVIEW_NEEDED', 'Case sent back', left(why, 300), format('/admin/cases/%s', r.id));
    return 'ADMIN_REVIEW';
  elsif action is distinct from 'APPROVE' then
    perform campus_private.fail('Choose approve, reject or send back');
  end if;

  item := campus_private.releasable_item(r, coalesce(for_item, r.item_id));
  perform campus_private.add_decision(r, item.id, 'PRINCIPAL', 'APPROVED', why);
  perform campus_private.approve_request(r, item);
  return 'APPROVED';
end;
$$;

create function campus.revoke_approval(for_request uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(revoke_approval.reason);
  r campus.requests%rowtype;
begin
  perform campus_private.require_role('PRINCIPAL');
  select * into r from campus.requests where id = for_request for update;
  if not found or r.state <> 'APPROVED' then perform campus_private.fail('Only an approved request waiting for collection can be revoked'); end if;
  perform campus_private.add_decision(r, r.item_id, 'PRINCIPAL', 'REVOKED', why);
  perform campus_private.close_request(r.id, 'PRINCIPAL_REVIEW', null);
  update campus.requests set closed_at = null, principal_because = 'Approval revoked' where id = r.id;
  perform campus_private.tell_student(r, 'Your approval is on hold while the college checks it again.');
end;
$$;

-- -----------------------------------------------------------------------------
-- Student actions
-- -----------------------------------------------------------------------------
create function campus.my_request(for_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'title', r.title, 'description', r.description, 'category', r.category, 'location', r.location,
    'lost_on', r.lost_on, 'created_at', r.created_at, 'closed_at', r.closed_at, 'reason', r.close_reason,
    'state', case when r.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW') then 'BEING_CHECKED' else r.state end,
    'collect_by', r.collect_by,
    'can_appeal', r.state = 'REJECTED' and r.appealed_at is null
      and r.closed_at > now() - make_interval(days => campus_private.setting_int('appeal_days', 7)),
    'code', (select c.code from campus.request_codes c where c.request_id = r.id and r.state = 'APPROVED'),
    'code_locked', exists (select 1 from campus.request_codes c where c.request_id = r.id and c.locked_at is not null),
    'item', case when r.state in ('APPROVED', 'COLLECTED') then (
      select jsonb_build_object('tag', i.tag, 'title', i.title, 'returned_at', i.returned_at,
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
                   from campus.desk_item_photos p where p.item_id = i.id))
      from campus.desk_items i where i.id = r.item_id) end)
  from campus.requests r where r.id = for_request and r.student_id = (select auth.uid())
$$;

create function campus_private.can_view_desk_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from campus.desk_item_photos p join campus.requests r on r.item_id = p.item_id
    where p.storage_path = path and r.student_id = (select auth.uid()) and r.state in ('APPROVED', 'COLLECTED')
  )
$$;
create policy "desk photos: student views an approved item" on storage.objects
  for select to authenticated
  using (bucket_id = 'campus-desk-photos' and campus_private.can_view_desk_photo(name));

create function campus.withdraw_request(for_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  r campus.requests%rowtype;
begin
  select * into r from campus.requests where id = for_request and student_id = uid for update;
  if not found or r.state not in ('NOT_AT_DESK', 'QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED') then
    perform campus_private.fail('This request is already closed');
  end if;
  perform campus_private.close_request(r.id, 'WITHDRAWN', null);
  perform campus_private.record_event('REQUEST_WITHDRAWN', 'REQUEST', r.id, null, jsonb_build_object('state', r.state));
end;
$$;

create function campus.appeal_request(for_request uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  why text := campus_private.clean_reason(appeal_request.reason);
  r campus.requests%rowtype;
begin
  select * into r from campus.requests where id = for_request and student_id = uid for update;
  if not found or r.state <> 'REJECTED' then perform campus_private.fail('Only a rejected request can be appealed'); end if;
  if r.appealed_at is not null then perform campus_private.fail('You can appeal only once'); end if;
  if r.closed_at < now() - make_interval(days => campus_private.setting_int('appeal_days', 7)) then
    perform campus_private.fail('The time to appeal has passed');
  end if;
  update campus.requests set appealed_at = now() where id = r.id;
  insert into campus.request_messages (request_id, sender_kind, sender_id, sender_name, body)
    values (r.id, 'STUDENT', uid, r.student_name, 'Appeal: ' || why);
  perform campus_private.send_to_principal(r, null, 'The student appealed a rejection');
  perform campus_private.record_event('REQUEST_APPEALED', 'REQUEST', r.id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Handover at the guard desk
-- -----------------------------------------------------------------------------
-- Checks a tag and code. Returns a result instead of raising an error, because
-- an error would undo the count of wrong attempts.
create function campus_private.check_release(item_tag bigint, pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item campus.desk_items%rowtype;
  r campus.requests%rowtype;
  c campus.request_codes%rowtype;
  most int := campus_private.setting_int('max_wrong_codes', 5);
begin
  select * into r from campus.requests
    where state = 'APPROVED' and item_id = (select id from campus.desk_items where tag = item_tag) for update;
  if not found or r.collect_by < now() then
    return jsonb_build_object('ok', false, 'message', 'No approved collection for this item');
  end if;
  select * into item from campus.desk_items where id = r.item_id for update;
  select * into c from campus.request_codes where request_id = r.id for update;
  if c.locked_at is not null then
    return jsonb_build_object('ok', false, 'message', 'Locked after too many wrong codes. An admin must issue a new code');
  end if;
  if c.code is distinct from upper(btrim(coalesce(pickup_code, ''))) then
    update campus.request_codes set wrong_attempts = wrong_attempts + 1,
      locked_at = case when wrong_attempts + 1 >= most then now() end where request_id = r.id;
    perform campus_private.record_event('WRONG_CODE', 'ITEM', item.id);
    if c.wrong_attempts + 1 >= most then
      perform campus_private.record_event('CODE_LOCKED', 'ITEM', item.id);
      perform campus_private.notify_role('ADMIN', 'OVERSIGHT', 'Pickup locked',
        format('Item %s was locked after %s wrong codes.', item.tag, most), format('/admin/cases/%s', r.id));
      perform campus_private.notify_role('PRINCIPAL', 'OVERSIGHT', 'Pickup locked',
        format('Item %s was locked after %s wrong codes.', item.tag, most), '/principal');
    end if;
    return jsonb_build_object('ok', false, 'message', 'That code doesn''t match this item');
  end if;
  return jsonb_build_object('ok', true, 'request_id', r.id, 'item_id', item.id, 'tag', item.tag, 'title', item.title,
    'category', item.category, 'student_name', r.student_name, 'roll_number', r.roll_number,
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
               from campus.desk_item_photos p where p.item_id = item.id));
end;
$$;

create function campus.lookup_release(item_tag bigint, pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform campus_private.require_role('GUARD');
  return campus_private.check_release(item_tag, pickup_code) - 'request_id';
end;
$$;

create function campus.complete_release(item_tag bigint, pickup_code text, id_checked boolean,
                                        device_unlocked boolean default null, device_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('GUARD');
  result jsonb;
  r campus.requests%rowtype;
begin
  if id_checked is distinct from true then perform campus_private.fail('Check the student''s college ID first'); end if;
  result := campus_private.check_release(item_tag, pickup_code);
  if not (result ->> 'ok')::boolean then return result; end if;
  if result ->> 'category' = 'Electronics' and device_unlocked is distinct from true
     and char_length(btrim(coalesce(device_note, ''))) not between 5 and 300 then
    perform campus_private.fail('Ask the student to unlock the device, or write why they couldn''t');
  end if;
  if exists (select 1 from campus.decisions d where d.request_id = (result ->> 'request_id')::uuid
             and d.decided_by = uid and d.outcome = 'APPROVED') then
    perform campus_private.fail('You approved this request, so someone else must hand the item over');
  end if;
  update campus.requests set state = 'COLLECTED', closed_at = now(), updated_at = now()
    where id = (result ->> 'request_id')::uuid returning * into r;
  update campus.desk_items set state = 'RETURNED', returned_at = now(), released_by = uid,
    collector_name = r.student_name, collector_roll = r.roll_number where id = r.item_id;
  delete from campus.request_codes where request_id = r.id;
  perform campus_private.record_event('ITEM_RELEASED', 'ITEM', r.item_id, nullif(btrim(device_note), ''), null,
    jsonb_build_object('request_id', r.id, 'id_checked', true, 'device_unlocked', device_unlocked));
  perform campus_private.tell_student(r, 'Your item was handed over just now. If this wasn''t you, tell the college at once.');
  return jsonb_build_object('ok', true, 'tag', item_tag, 'title', result ->> 'title', 'student_name', r.student_name);
end;
$$;

create function campus.reissue_code(for_request uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(reissue_code.reason);
  r campus.requests%rowtype;
begin
  perform campus_private.require_role('ADMIN');
  select * into r from campus.requests where id = for_request and state = 'APPROVED' for update;
  if not found then perform campus_private.fail('This request isn''t waiting for collection'); end if;
  update campus.request_codes set code = campus_private.random_code(6), wrong_attempts = 0, locked_at = null
    where request_id = r.id;
  perform campus_private.record_event('CODE_REISSUED', 'REQUEST', r.id, why);
  perform campus_private.tell_student(r, 'You have a new pickup code. The old one no longer works.');
end;
$$;

-- -----------------------------------------------------------------------------
-- Leaving and data export
-- -----------------------------------------------------------------------------
create or replace function campus_private.prepare_account_deletion(target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from campus.profiles where id = target_id and role <> 'STUDENT') then
    perform campus_private.fail('Staff accounts can''t leave. Ask the principal to remove your staff role first');
  end if;
  if exists (select 1 from campus.requests where student_id = target_id and state = 'APPROVED') then
    perform campus_private.fail('Collect your approved item or withdraw the request first');
  end if;
  update campus.claims set status = 'WITHDRAWN', decided_at = now()
    where claimant_id = target_id and status = 'PENDING';
  -- Collected requests stay as the record of who received the item.
  delete from campus.requests where student_id = target_id and state <> 'COLLECTED';
end;
$$;

alter function campus.export_my_data() rename to export_old_data;
alter function campus.export_old_data() set schema campus_private;
create function campus.export_my_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select campus_private.export_old_data() || jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(campus.my_request((r ->> 'id')::uuid)), '[]') from jsonb_array_elements(campus.my_requests()) r),
    'request_messages', (select coalesce(jsonb_agg(jsonb_build_object('body', m.body, 'created_at', m.created_at) order by m.id), '[]')
                         from campus.request_messages m where m.sender_id = (select auth.uid())))
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.add_decision(campus.requests,uuid,text,text,text)', 'campus_private.close_request(uuid,text,text)',
    'campus_private.releasable_item(campus.requests,uuid)',
    'campus_private.approve_request(campus.requests,campus.desk_items)',
    'campus_private.send_to_principal(campus.requests,uuid,text)', 'campus_private.can_view_desk_photo(text)',
    'campus_private.check_release(bigint,text)', 'campus_private.export_old_data()',
    'campus.admin_decide(uuid,text,uuid,text)', 'campus.principal_decide(uuid,text,uuid,text)',
    'campus.revoke_approval(uuid,text)', 'campus.my_request(uuid)', 'campus.withdraw_request(uuid)',
    'campus.appeal_request(uuid,text)', 'campus.lookup_release(bigint,text)',
    'campus.complete_release(bigint,text,boolean,boolean,text)', 'campus.reissue_code(uuid,text)', 'campus.export_my_data()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus_private.can_view_desk_photo(text), campus_private.export_old_data() to authenticated;
grant execute on function campus.admin_decide(uuid, text, uuid, text), campus.principal_decide(uuid, text, uuid, text),
  campus.revoke_approval(uuid, text), campus.my_request(uuid), campus.withdraw_request(uuid),
  campus.appeal_request(uuid, text), campus.lookup_release(bigint, text),
  campus.complete_release(bigint, text, boolean, boolean, text), campus.reissue_code(uuid, text),
  campus.export_my_data() to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Apply the migration and run the tests**

Run: `npx supabase migration up` then `npx tsx --test supabase/tests/custody.test.ts`
Expected: `pass 28`, `fail 0`

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "Add two-level approval, appeals and coded handover"
```

---

### Task 5: Stock counts, disposal, deadlines and red flags

**Files:**
- Create: `supabase/migrations/20261224105000_oversight.sql`
- Modify: `supabase/tests/custody.test.ts`, `supabase/tests/support.ts`

**Interfaces:**
- Consumes: `close_request` from Task 4, `notify_role` from Task 2
- Produces: `campus.start_stock_count() uuid`, `mark_counted(for_count, for_item, is_present)`, `finish_stock_count(for_count) jsonb`, `restore_item`, `propose_disposal(for_item, outcome, recipient, reason) uuid`, `decide_disposal(for_disposal, approve, reason)`, `set_high_value_categories(categories, reason)`, `red_flags() jsonb`; hourly cron job `campus-custody-sweep`

- [ ] **Step 1: Write the failing tests**

In `tidy`, add this after the first `delete` line:

```ts
  await sql`update campus.stock_counts set finished_at = now() where finished_at is null`;
```

Append to `supabase/tests/custody.test.ts`:

```ts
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
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx tsx --test supabase/tests/custody.test.ts`
Expected: the new tests FAIL (`red_flags` and `start_stock_count` do not exist)

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261224105000_oversight.sql`:

```sql
-- =============================================================================
-- Stock counts, disposal, deadlines and red flags.
-- =============================================================================
create table campus.stock_counts (
  id uuid primary key default gen_random_uuid(),
  started_by uuid references campus.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index stock_counts_one_open on campus.stock_counts ((true)) where finished_at is null;

create table campus.stock_count_lines (
  count_id uuid not null references campus.stock_counts (id) on delete cascade,
  item_id uuid not null references campus.desk_items (id) on delete cascade,
  present boolean,
  primary key (count_id, item_id)
);

create table campus.disposals (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references campus.desk_items (id) on delete cascade,
  outcome text not null check (outcome in ('DONATED', 'DISPOSED')),
  recipient text not null check (char_length(btrim(recipient)) between 3 and 160),
  reason text not null,
  proposed_by uuid references campus.profiles (id) on delete set null,
  proposed_at timestamptz not null default now(),
  approved boolean,
  decided_by uuid references campus.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_reason text
);
create unique index disposals_one_open on campus.disposals (item_id) where approved is null;

alter table campus.stock_counts enable row level security;
alter table campus.stock_count_lines enable row level security;
alter table campus.disposals enable row level security;
create policy "stock counts: reviewers read" on campus.stock_counts
  for select to authenticated using ((select campus_private.is_reviewer()));
create policy "stock lines: reviewers read" on campus.stock_count_lines
  for select to authenticated using ((select campus_private.is_reviewer()));
create policy "disposals: reviewers read" on campus.disposals
  for select to authenticated using ((select campus_private.is_reviewer()));
revoke all on campus.stock_counts, campus.stock_count_lines, campus.disposals from public, anon, authenticated;
grant select on campus.stock_counts, campus.stock_count_lines, campus.disposals to authenticated;

-- -----------------------------------------------------------------------------
-- Stock counts
-- -----------------------------------------------------------------------------
create function campus.start_stock_count() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN');
  new_id uuid;
begin
  if exists (select 1 from campus.stock_counts where finished_at is null) then
    perform campus_private.fail('A stock count is already open');
  end if;
  insert into campus.stock_counts (started_by) values (uid) returning id into new_id;
  insert into campus.stock_count_lines (count_id, item_id)
    select new_id, id from campus.desk_items where state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED');
  perform campus_private.record_event('COUNT_STARTED', 'STOCK_COUNT', new_id);
  return new_id;
end;
$$;

create function campus.mark_counted(for_count uuid, for_item uuid, is_present boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform campus_private.require_role('ADMIN');
  update campus.stock_count_lines l set present = is_present
    from campus.stock_counts c
    where c.id = l.count_id and c.finished_at is null and l.count_id = for_count and l.item_id = for_item;
  if not found then perform campus_private.fail('That item isn''t in an open count'); end if;
end;
$$;

create function campus.finish_stock_count(for_count uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item campus.desk_items%rowtype;
  waiting campus.requests%rowtype;
  missing int := 0;
begin
  perform campus_private.require_role('ADMIN');
  perform 1 from campus.stock_counts where id = for_count and finished_at is null for update;
  if not found then perform campus_private.fail('This count is already finished'); end if;
  -- Items handed over or disposed of during the count need no answer.
  if exists (select 1 from campus.stock_count_lines l join campus.desk_items i on i.id = l.item_id
             where l.count_id = for_count and l.present is null and i.state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED')) then
    perform campus_private.fail('Mark every item as present or missing first');
  end if;
  for waiting in
    select r.* from campus.requests r join campus.stock_count_lines l on l.item_id = r.item_id
    where l.count_id = for_count and l.present = false and r.state = 'APPROVED' order by r.id for update of r
  loop
    perform campus_private.close_request(waiting.id, 'PRINCIPAL_REVIEW', null);
    update campus.requests set closed_at = null, principal_because = 'The approved item is missing' where id = waiting.id;
    perform campus_private.tell_student(waiting, 'Your collection is on hold while the college checks your item.');
  end loop;
  for item in
    select i.* from campus.desk_items i join campus.stock_count_lines l on l.item_id = i.id
    where l.count_id = for_count and l.present = false and i.state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED')
    order by i.id for update of i
  loop
    update campus.desk_items set state = 'MISSING' where id = item.id;
    update campus.disposals set approved = false, decided_at = now(), decision_reason = 'Item missing at stock count'
      where item_id = item.id and approved is null;
    perform campus_private.record_event('ITEM_MISSING', 'ITEM', item.id, null, jsonb_build_object('state', item.state));
    perform campus_private.notify_role('PRINCIPAL', 'OVERSIGHT', 'Item missing',
      format('Item %s was not found during a stock count.', item.tag), '/principal');
    missing := missing + 1;
  end loop;
  update campus.stock_counts set finished_at = now() where id = for_count;
  perform campus_private.record_event('COUNT_FINISHED', 'STOCK_COUNT', for_count, null, null, jsonb_build_object('missing', missing));
  return jsonb_build_object('missing', missing);
end;
$$;

create function campus.restore_item(for_item uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(restore_item.reason);
begin
  perform campus_private.require_role('PRINCIPAL');
  update campus.desk_items set state = 'HELD' where id = for_item and state = 'MISSING';
  if not found then perform campus_private.fail('Only a missing item can be restored'); end if;
  perform campus_private.record_event('ITEM_RESTORED', 'ITEM', for_item, why);
end;
$$;

-- -----------------------------------------------------------------------------
-- Disposal: an admin proposes, the principal decides
-- -----------------------------------------------------------------------------
create function campus.propose_disposal(for_item uuid, outcome text, recipient text, reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN');
  why text := campus_private.clean_reason(propose_disposal.reason);
  item campus.desk_items%rowtype;
  days int := campus_private.setting_int('disposal_after_days', 60);
  new_id uuid;
begin
  select * into item from campus.desk_items where id = for_item for update;
  if not found or item.state <> 'HELD' then perform campus_private.fail('Only items held at the desk can be disposed of'); end if;
  if item.received_at > now() - make_interval(days => days) then
    perform campus_private.fail(format('Items are kept for %s days first', days));
  end if;
  if exists (select 1 from campus.request_matches m join campus.requests r on r.id = m.request_id
             where m.item_id = item.id and m.state <> 'RULED_OUT' and r.state in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW')) then
    perform campus_private.fail('A student''s request for this item is still open');
  end if;
  insert into campus.disposals (item_id, outcome, recipient, reason, proposed_by)
    values (item.id, propose_disposal.outcome, btrim(propose_disposal.recipient), why, uid) returning id into new_id;
  update campus.desk_items set state = 'DISPOSAL_PROPOSED' where id = item.id;
  perform campus_private.record_event('DISPOSAL_PROPOSED', 'ITEM', item.id, why, null,
    jsonb_build_object('outcome', propose_disposal.outcome, 'recipient', propose_disposal.recipient));
  perform campus_private.notify_role('PRINCIPAL', 'REVIEW_NEEDED', 'Disposal to approve',
    format('An admin proposed disposing of item %s.', item.tag), '/principal');
  return new_id;
end;
$$;

create function campus.decide_disposal(for_disposal uuid, approve boolean, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('PRINCIPAL');
  why text := campus_private.clean_reason(decide_disposal.reason);
  d campus.disposals%rowtype;
begin
  if approve is null then perform campus_private.fail('Approve or refuse'); end if;
  select * into d from campus.disposals where id = for_disposal;
  -- Same lock order as a stock count: the item first.
  perform 1 from campus.desk_items where id = d.item_id for update;
  select * into d from campus.disposals where id = for_disposal for update;
  if d.id is null or d.approved is not null then perform campus_private.fail('This was already decided'); end if;
  if d.proposed_by = uid then perform campus_private.fail('Someone else must decide your own proposal'); end if;
  update campus.disposals set approved = approve, decided_by = uid, decided_at = now(), decision_reason = why where id = d.id;
  update campus.desk_items set state = case when approve then 'DISPOSED' else 'HELD' end where id = d.item_id;
  perform campus_private.record_event(case when approve then 'DISPOSAL_APPROVED' else 'DISPOSAL_REFUSED' end, 'ITEM', d.item_id, why);
end;
$$;

create function campus.set_high_value_categories(categories text[], reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(set_high_value_categories.reason);
  before_value jsonb;
begin
  perform campus_private.require_role('PRINCIPAL');
  if categories is null or not categories <@ campus_private.item_categories() then perform campus_private.fail('Unknown category'); end if;
  select value into before_value from campus_private.settings where key = 'high_value_categories' for update;
  update campus_private.settings set value = to_jsonb(categories) where key = 'high_value_categories';
  perform campus_private.record_event('HIGH_VALUE_LIST_CHANGED', 'SETTING', null, why, before_value, to_jsonb(categories));
end;
$$;

-- -----------------------------------------------------------------------------
-- Deadlines, hourly
-- -----------------------------------------------------------------------------
create function campus_private.run_custody_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
  expired int := 0;
  uncollected int := 0;
begin
  for r in
    select * from campus.requests
    where (state = 'NOT_AT_DESK' and watch_until < now()) or (state = 'APPROVED' and collect_by < now())
    order by id for update skip locked
  loop
    perform campus_private.close_request(r.id, 'EXPIRED',
      case when r.state = 'APPROVED' then 'Not collected in time.' else 'Nothing matching was handed in.' end);
    if r.state = 'APPROVED' then
      uncollected := uncollected + 1;
      perform campus_private.tell_student(r, 'The time to collect your item has passed. Send a new request if you still need it.');
      perform campus_private.record_event('COLLECTION_EXPIRED', 'REQUEST', r.id);
    else
      expired := expired + 1;
    end if;
  end loop;
  return jsonb_build_object('expired', expired, 'uncollected', uncollected);
end;
$$;
select cron.schedule('campus-custody-sweep', '15 * * * *', $$select campus_private.run_custody_sweep()$$);

-- -----------------------------------------------------------------------------
-- Red flags. They point the principal at log entries; they never block anyone.
-- -----------------------------------------------------------------------------
create function campus.red_flags() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('PRINCIPAL');
  return coalesce((
    with recent as (
      select * from campus.audit_events where created_at > now() - interval '90 days'
    ), releases as (
      select i.released_by as guard_id, d.decided_by as admin_id, count(*) as n, sum(count(*)) over () as total
      from campus.desk_items i
      join campus.requests r on r.item_id = i.id and r.state = 'COLLECTED'
      join lateral (select decided_by from campus.decisions where request_id = r.id and level = 'ADMIN' and outcome in ('APPROVED', 'ESCALATED')
                    order by id desc limit 1) d on true
      where i.high_value and i.returned_at > now() - interval '90 days'
      group by 1, 2
    ), flags as (
      select 'CODE_LOCKED' as kind, target_id, null::uuid as other_id, count(*) as n from recent where action = 'CODE_LOCKED' group by target_id
      union all
      select 'ITEM_MISSING', id, null, 1 from campus.desk_items where state = 'MISSING'
      union all
      select 'HIGH_VALUE_CORRECTED', e.target_id, null, count(*) from recent e join campus.desk_items i on i.id = e.target_id
        where e.action = 'CORRECTION_APPROVED' and i.high_value group by e.target_id
      union all
      select 'MANY_CORRECTIONS', actor_id, null, count(*) from recent
        where action = 'CORRECTION_ASKED' and created_at > now() - interval '30 days' group by actor_id having count(*) >= 5
      union all
      select 'MANY_REQUESTS', student_id, null, count(*) from campus.requests
        where student_id is not null and created_at > now() - interval '60 days'
        group by student_id having count(*) >= 5 or count(*) filter (where state = 'REJECTED') >= 3
      union all
      select 'SAME_PAIR', admin_id, guard_id, n from releases where total >= 5 and n >= 3 and n * 2 >= total
    )
    select jsonb_agg(jsonb_build_object('kind', kind, 'target_id', target_id, 'other_id', other_id, 'count', n) order by kind, n desc) from flags
  ), '[]'::jsonb);
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.run_custody_sweep()', 'campus.start_stock_count()', 'campus.mark_counted(uuid,uuid,boolean)',
    'campus.finish_stock_count(uuid)', 'campus.restore_item(uuid,text)', 'campus.propose_disposal(uuid,text,text,text)',
    'campus.decide_disposal(uuid,boolean,text)', 'campus.set_high_value_categories(text[],text)', 'campus.red_flags()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus.start_stock_count(), campus.mark_counted(uuid, uuid, boolean), campus.finish_stock_count(uuid),
  campus.restore_item(uuid, text), campus.propose_disposal(uuid, text, text, text), campus.decide_disposal(uuid, boolean, text),
  campus.set_high_value_categories(text[], text), campus.red_flags() to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Apply the migration and run the tests**

Run: `npx supabase migration up` then `npx tsx --test supabase/tests/custody.test.ts`
Expected: `pass 34`, `fail 0`

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "Add stock counts, disposal, deadlines and red flags"
```

---

### Task 6: Full check

**Files:**
- Modify: `DEPLOY.md`

**Interfaces:**
- Consumes: everything above

- [ ] **Step 1: Warn against early deployment**

Add under the title of `DEPLOY.md`:

```markdown
> **Do not push the `20261224` migrations yet.** They rename the staff roles the live app relies on. They go out together with the new frontend at the end of phase 4.
```

- [ ] **Step 2: Run everything**

Run in the root: `npm run test:unit`, `npm run test:db`, `npx supabase db advisors --level warn`.
Run in `frontend/`: `npm run lint`, `npm test`, `npm run build`. Run in `e2e/`: `npm test`.
Expected: `test:db` reports `pass 60`, `fail 0`; the advisors report no issues; Playwright passes, with the two `fixme` tests skipped.

- [ ] **Step 3: Commit**

```bash
git add DEPLOY.md
git commit -m "Warn against deploying the custody migrations early"
```

## Left for later phases

- Phase 2: the `submit-request` Edge Function, item embedding, threshold tuning on 40 pairs, and the student screens.
- Phase 3: guard, admin and principal dashboards, bringing back people management and area editing.
- Phase 4: moving old data, removing the old functions and public reading, the browser tests, and the README.
