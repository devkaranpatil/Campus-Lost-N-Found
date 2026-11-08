-- =============================================================================
-- Campus Lost & Found on Supabase
--
-- Schemas
--   campus          exposed to the Data API; every table has RLS + explicit grants
--   campus_private  not exposed; helper functions, embeddings and settings
--
-- This project's auth is shared with another app, so campus data only exists
-- for users who have a campus.profiles row (created at campus sign-up, or by
-- "joining" from an existing account).
-- =============================================================================

create extension if not exists vector with schema extensions;

create schema if not exists campus;
create schema if not exists campus_private;

grant usage on schema campus to anon, authenticated, service_role;
-- Policies call a few helpers in campus_private, so the API roles need usage;
-- EXECUTE is granted function by function below.
grant usage on schema campus_private to anon, authenticated, service_role;
alter default privileges in schema campus revoke execute on functions from public;
alter default privileges in schema campus_private revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- Reference lists (kept in sync with frontend/src/types/item.ts)
-- -----------------------------------------------------------------------------
create or replace function campus_private.item_categories() returns text[]
language sql immutable set search_path = '' as $$
  select array['Electronics','ID Cards','Wallets','Keys','Books','Study Material','Stationery','Bags','Clothing','Accessories','Other']
$$;

create or replace function campus_private.campus_locations() returns text[]
language sql immutable set search_path = '' as $$
  select array['Library','Canteen','Canteen Area','Main Building','Labs','Computer Lab','Auditorium','Parking','Parking Lot','Sports Ground','Sports Field','Hostel','Other']
$$;

-- Table check constraints call these as the inserting role.
grant execute on function campus_private.item_categories() to anon, authenticated, service_role;
grant execute on function campus_private.campus_locations() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Settings
-- -----------------------------------------------------------------------------
create table campus_private.settings (
  key text primary key,
  value jsonb not null
);
insert into campus_private.settings (key, value) values
  ('allowed_email_domains', '[]'),          -- e.g. ["pict.edu"]; empty = any domain
  ('max_pending_claims', '3'),
  ('max_daily_claims', '10'),
  ('report_ttl_days', '60'),
  ('report_reminder_days', '7'),
  ('match_threshold', '0.83');              -- cosine similarity for match alerts

create or replace function campus_private.setting_int(setting_key text, fallback int) returns int
language sql stable set search_path = '' as $$
  select coalesce((select (value #>> '{}')::int from campus_private.settings where key = setting_key), fallback)
$$;

-- -----------------------------------------------------------------------------
-- Profiles
-- -----------------------------------------------------------------------------
create table campus.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  email text not null,
  role text not null default 'USER' check (role in ('USER', 'ADMIN')),
  suspended_at timestamptz,
  suspended_reason text check (char_length(suspended_reason) <= 300),
  -- per alert type: {"CLAIM_ACCEPTED": false} turns that channel off
  email_alerts jsonb not null default '{}'::jsonb,
  push_alerts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Role/suspension helpers used by policies. SECURITY DEFINER so a policy on
-- profiles itself doesn't recurse; they only ever answer about the caller.
create or replace function campus_private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from campus.profiles
    where id = (select auth.uid()) and suspended_at is null
  )
$$;

create or replace function campus_private.is_guard() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from campus.profiles
    where id = (select auth.uid()) and role = 'ADMIN' and suspended_at is null
  )
$$;

grant execute on function campus_private.is_member() to anon, authenticated;
grant execute on function campus_private.is_guard() to anon, authenticated;

alter table campus.profiles enable row level security;

create policy "profiles: read own, guards read all" on campus.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select campus_private.is_guard()));

-- Existing users of the shared project can join the campus app themselves.
create policy "profiles: join as a student" on campus.profiles
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and role = 'USER'
    and suspended_at is null
    and email = ((select auth.jwt()) ->> 'email')
  );

create policy "profiles: edit own settings" on campus.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

grant select on campus.profiles to authenticated;
grant insert (id, name, email) on campus.profiles to authenticated;
-- Only these columns are user-editable; role and suspension go through guard functions.
grant update (name, email_alerts, push_alerts) on campus.profiles to authenticated;

-- Campus sign-ups (signUp with data: { app: 'campus', name }) get a profile.
create or replace function campus_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.raw_user_meta_data ->> 'app' = 'campus' then
    insert into campus.profiles (id, name, email)
    values (
      new.id,
      left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 60),
      new.email
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

create trigger campus_on_auth_user_created
  after insert on auth.users
  for each row execute function campus_private.handle_new_user();

-- Optional allowlist of campus email domains. Only applies to campus sign-ups,
-- so the other app sharing this project is unaffected.
create or replace function campus_private.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  allowed jsonb := (select value from campus_private.settings where key = 'allowed_email_domains');
  email_domain text := lower(split_part(event -> 'user' ->> 'email', '@', 2));
begin
  if coalesce(event -> 'user' -> 'user_metadata' ->> 'app', '') <> 'campus'
     or allowed is null or jsonb_array_length(allowed) = 0
     or allowed ? email_domain then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 400,
    'message', 'Please register with your campus email address'
  ));
end;
$$;

grant usage on schema campus_private to supabase_auth_admin;
grant execute on function campus_private.hook_before_user_created(jsonb) to supabase_auth_admin;
grant select on campus_private.settings to supabase_auth_admin;

-- -----------------------------------------------------------------------------
-- Items (lost / found reports)
-- -----------------------------------------------------------------------------
create table campus.items (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references campus.profiles (id) on delete cascade,
  reporter_name text not null default '',
  type text not null check (type in ('LOST', 'FOUND')),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  category text not null check (category = any (campus_private.item_categories())),
  location text not null check (location = any (campus_private.campus_locations())),
  item_date date not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED')),
  contact_info text not null check (char_length(btrim(contact_info)) between 1 and 160),
  verification_question text check (char_length(verification_question) <= 200),
  custody text not null default 'WITH_REPORTER' check (custody in ('WITH_REPORTER', 'AT_DESK')),
  desk_received_at timestamptz,
  last_active_at timestamptz not null default now(),
  expiry_reminder_sent_at timestamptz,
  archived_at timestamptz,
  returned_at timestamptz,
  disposal_outcome text check (disposal_outcome in ('DONATED', 'DISPOSED')),
  disposal_note text check (char_length(disposal_note) <= 300),
  disposed_at timestamptz,
  search tsvector generated always as (to_tsvector('english', title || ' ' || description)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index items_reporter_idx on campus.items (reporter_id);
create index items_filter_idx on campus.items (status, type, category, location, created_at desc);
create index items_search_idx on campus.items using gin (search);
create index items_expiry_idx on campus.items (status, last_active_at);

-- Private: the expected answer to the ownership question.
create table campus.item_secrets (
  item_id uuid primary key references campus.items (id) on delete cascade,
  verification_secret text not null check (char_length(verification_secret) between 1 and 200)
);

create table campus.item_images (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references campus.items (id) on delete cascade,
  storage_path text not null unique,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index item_images_item_idx on campus.item_images (item_id, position);

-- Semantic search vectors (gte-small, 384 dims), written by the embed-item Edge Function.
create table campus_private.item_embeddings (
  item_id uuid primary key references campus.items (id) on delete cascade,
  embedding extensions.vector(384) not null,
  updated_at timestamptz not null default now()
);
create index item_embeddings_hnsw on campus_private.item_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

create or replace function campus_private.owns_item(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.items where id = target and reporter_id = (select auth.uid()))
$$;
grant execute on function campus_private.owns_item(uuid) to authenticated;

alter table campus.items enable row level security;
alter table campus.item_secrets enable row level security;
alter table campus.item_images enable row level security;

create policy "items: anyone can read" on campus.items
  for select to anon, authenticated using (true);
create policy "items: members report" on campus.items
  for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (select campus_private.is_member()));
create policy "items: owner or guard edits" on campus.items
  for update to authenticated
  using ((reporter_id = (select auth.uid()) and (select campus_private.is_member())) or (select campus_private.is_guard()))
  with check ((reporter_id = (select auth.uid()) and (select campus_private.is_member())) or (select campus_private.is_guard()));
create policy "items: owner or guard deletes" on campus.items
  for delete to authenticated
  using (reporter_id = (select auth.uid()) or (select campus_private.is_guard()));

grant select on campus.items to anon, authenticated;
-- Status, custody, expiry and disposal are only changed by the functions below.
grant insert (type, title, description, category, location, item_date, contact_info, verification_question)
  on campus.items to authenticated;
grant update (title, description, category, location, item_date, contact_info, verification_question)
  on campus.items to authenticated;
grant delete on campus.items to authenticated;

create policy "item secrets: owner or guard" on campus.item_secrets
  for all to authenticated
  using ((select campus_private.owns_item(item_id)) or (select campus_private.is_guard()))
  with check ((select campus_private.owns_item(item_id)) or (select campus_private.is_guard()));
grant select, insert, update, delete on campus.item_secrets to authenticated;

create policy "item images: anyone can read" on campus.item_images
  for select to anon, authenticated using (true);
create policy "item images: owner adds" on campus.item_images
  for insert to authenticated
  with check ((select campus_private.owns_item(item_id)) and (select campus_private.is_member()));
create policy "item images: owner or guard removes" on campus.item_images
  for delete to authenticated
  using ((select campus_private.owns_item(item_id)) or (select campus_private.is_guard()));
grant select on campus.item_images to anon, authenticated;
grant insert (item_id, storage_path, position) on campus.item_images to authenticated;
grant delete on campus.item_images to authenticated;

-- Reporter name and timestamps are filled in by the database.
create or replace function campus_private.items_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.reporter_name := coalesce((select name from campus.profiles where id = new.reporter_id), '');
    new.last_active_at := now();
    if new.item_date > current_date + 1 then
      raise exception 'The date can''t be in the future' using errcode = 'check_violation';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger items_before_write before insert or update on campus.items
  for each row execute function campus_private.items_before_write();

create or replace function campus_private.limit_item_images() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from campus.item_images where item_id = new.item_id) >= 4 then
    raise exception 'A report can have at most 4 photos' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger item_images_limit before insert on campus.item_images
  for each row execute function campus_private.limit_item_images();

-- -----------------------------------------------------------------------------
-- Claims, pickup codes, messages
-- -----------------------------------------------------------------------------
create table campus.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references campus.items (id) on delete set null,
  item_title text not null default '',
  claimant_id uuid not null default auth.uid() references campus.profiles (id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN')),
  student_name text not null check (char_length(btrim(student_name)) between 1 and 80),
  contact_number text not null check (char_length(btrim(contact_number)) between 1 and 40),
  roll_number text check (char_length(roll_number) <= 40),
  study_year text check (char_length(study_year) <= 40),
  message text check (char_length(message) <= 500),
  verification_answer text check (char_length(verification_answer) <= 300),
  decision_note text check (char_length(decision_note) <= 300),
  decided_by uuid references campus.profiles (id) on delete set null,
  decided_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references campus.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index claims_one_pending_per_item on campus.claims (item_id, claimant_id) where status = 'PENDING';
create index claims_claimant_idx on campus.claims (claimant_id, created_at desc);
create index claims_item_idx on campus.claims (item_id);

-- Private to the claimant (and guards at the desk); the reporter never sees it.
create table campus.claim_codes (
  claim_id uuid primary key references campus.claims (id) on delete cascade,
  pickup_code text not null unique
);

create table campus.messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references campus.claims (id) on delete cascade,
  sender_id uuid not null default auth.uid() references campus.profiles (id) on delete cascade,
  sender_name text not null default '',
  sender_role text not null default 'USER',
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_claim_idx on campus.messages (claim_id, created_at);

-- 'CLAIMANT', 'REPORTER' or null, for the calling user.
create or replace function campus_private.claim_party(target uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.claimant_id = (select auth.uid()) then 'CLAIMANT'
    when i.reporter_id = (select auth.uid()) then 'REPORTER'
  end
  from campus.claims c
  left join campus.items i on i.id = c.item_id
  where c.id = target
$$;
grant execute on function campus_private.claim_party(uuid) to authenticated;

create or replace function campus_private.owns_claim(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.claims where id = target and claimant_id = (select auth.uid()))
$$;
grant execute on function campus_private.owns_claim(uuid) to authenticated;

alter table campus.claims enable row level security;
alter table campus.claim_codes enable row level security;
alter table campus.messages enable row level security;

create policy "claims: claimant, reporter or guard reads" on campus.claims
  for select to authenticated
  using (
    claimant_id = (select auth.uid())
    or (select campus_private.owns_item(item_id))
    or (select campus_private.is_guard())
  );
create policy "claims: members claim" on campus.claims
  for insert to authenticated
  with check (claimant_id = (select auth.uid()) and (select campus_private.is_member()));
grant select on campus.claims to authenticated;
grant insert (item_id, student_name, contact_number, roll_number, study_year, message, verification_answer)
  on campus.claims to authenticated;

create policy "claim codes: claimant reads own" on campus.claim_codes
  for select to authenticated
  using ((select campus_private.owns_claim(claim_id)));
grant select on campus.claim_codes to authenticated;

create policy "messages: participants and guards read" on campus.messages
  for select to authenticated
  using ((select campus_private.claim_party(claim_id)) is not null or (select campus_private.is_guard()));
create policy "messages: participants write on open claims" on campus.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select campus_private.is_member())
    and (select campus_private.claim_party(claim_id)) is not null
  );
grant select on campus.messages to authenticated;
grant insert (claim_id, body) on campus.messages to authenticated;

-- Claim rules: open item, not your own, ownership answer, abuse limits.
create or replace function campus_private.claims_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target campus.items%rowtype;
begin
  select * into target from campus.items where id = new.item_id;
  if not found then
    raise exception 'Item not found' using errcode = 'no_data_found';
  end if;
  if target.status <> 'OPEN' then
    raise exception 'Only open reports can be claimed' using errcode = 'check_violation';
  end if;
  if target.reporter_id = new.claimant_id then
    raise exception 'You cannot claim your own report' using errcode = 'check_violation';
  end if;
  if target.verification_question is not null and coalesce(btrim(new.verification_answer), '') = '' then
    raise exception 'Please answer the reporter''s question: %', target.verification_question
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from campus.claims where item_id = new.item_id and claimant_id = new.claimant_id and status = 'PENDING') then
    raise exception 'You already have a pending claim on this item' using errcode = 'check_violation';
  end if;
  if (select count(*) from campus.claims where claimant_id = new.claimant_id and status = 'PENDING')
       >= campus_private.setting_int('max_pending_claims', 3) then
    raise exception 'You can have at most % pending claims at a time. Wait for a decision or withdraw one.',
      campus_private.setting_int('max_pending_claims', 3) using errcode = 'check_violation';
  end if;
  if (select count(*) from campus.claims where claimant_id = new.claimant_id and created_at > now() - interval '1 day')
       >= campus_private.setting_int('max_daily_claims', 10) then
    raise exception 'You''ve reached today''s limit of % claims. Try again tomorrow.',
      campus_private.setting_int('max_daily_claims', 10) using errcode = 'check_violation';
  end if;
  new.status := 'PENDING';
  new.item_title := target.title;
  return new;
end;
$$;
create trigger claims_before_insert before insert on campus.claims
  for each row execute function campus_private.claims_before_insert();

-- Conversations stay open only while the claim is pending or awaiting handover.
create or replace function campus_private.messages_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c campus.claims%rowtype;
begin
  select * into c from campus.claims where id = new.claim_id;
  if c.item_id is null or not (c.status = 'PENDING' or (c.status = 'ACCEPTED' and c.completed_at is null)) then
    raise exception 'This conversation is closed' using errcode = 'check_violation';
  end if;
  select name, role into new.sender_name, new.sender_role from campus.profiles where id = new.sender_id;
  new.body := btrim(new.body);
  return new;
end;
$$;
create trigger messages_before_insert before insert on campus.messages
  for each row execute function campus_private.messages_before_insert();

-- -----------------------------------------------------------------------------
-- Notifications, moderation, audit log, push subscriptions
-- -----------------------------------------------------------------------------
create table campus.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references campus.profiles (id) on delete cascade,
  type text not null check (type in (
    'MATCH_FOUND', 'CLAIM_RECEIVED', 'CLAIM_ACCEPTED', 'CLAIM_REJECTED', 'MESSAGE_RECEIVED',
    'ITEM_AT_DESK', 'ITEM_RETURNED', 'REPORT_EXPIRING', 'REPORT_ARCHIVED'
  )),
  title text not null check (char_length(title) <= 160),
  message text not null check (char_length(message) <= 500),
  link text not null default '/notifications',
  item_id uuid references campus.items (id) on delete cascade,
  matched_item_id uuid references campus.items (id) on delete cascade,
  claim_id uuid references campus.claims (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on campus.notifications (recipient_id, created_at desc);
create unique index notifications_one_match_alert
  on campus.notifications (recipient_id, item_id, matched_item_id) where type = 'MATCH_FOUND';

create table campus.moderation_reports (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references campus.items (id) on delete set null,
  item_title text not null default '',
  reported_by uuid not null default auth.uid() references campus.profiles (id) on delete cascade,
  reason text not null check (reason in ('SPAM', 'INAPPROPRIATE', 'FAKE_POST', 'WRONG_INFORMATION', 'OTHER')),
  details text check (char_length(details) <= 500),
  status text not null default 'PENDING' check (status in ('PENDING', 'RESOLVED', 'DISMISSED')),
  resolved_by uuid references campus.profiles (id) on delete set null,
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 300),
  item_deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index moderation_one_pending on campus.moderation_reports (item_id, reported_by) where status = 'PENDING';

create table campus.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references campus.profiles (id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default 'USER',
  action text not null,
  target_type text not null,
  target_id uuid,
  summary text not null check (char_length(summary) <= 300),
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on campus.audit_log (created_at desc);

create table campus.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references campus.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table campus.notifications enable row level security;
alter table campus.moderation_reports enable row level security;
alter table campus.audit_log enable row level security;
alter table campus.push_subscriptions enable row level security;

create policy "notifications: own" on campus.notifications
  for select to authenticated using (recipient_id = (select auth.uid()));
create policy "notifications: mark own read" on campus.notifications
  for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
grant select on campus.notifications to authenticated;
grant update (read_at) on campus.notifications to authenticated;

create policy "moderation: members flag posts" on campus.moderation_reports
  for insert to authenticated
  with check (reported_by = (select auth.uid()) and (select campus_private.is_member()));
create policy "moderation: reporter or guard reads" on campus.moderation_reports
  for select to authenticated
  using (reported_by = (select auth.uid()) or (select campus_private.is_guard()));
grant select on campus.moderation_reports to authenticated;
grant insert (item_id, reason, details) on campus.moderation_reports to authenticated;

create policy "audit log: guards read" on campus.audit_log
  for select to authenticated using ((select campus_private.is_guard()));
grant select on campus.audit_log to authenticated;

create policy "push: own devices" on campus.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, delete on campus.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth) on campus.push_subscriptions to authenticated;

create or replace function campus_private.moderation_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.item_title := coalesce((select title from campus.items where id = new.item_id), '');
  new.status := 'PENDING';
  return new;
end;
$$;
create trigger moderation_before_insert before insert on campus.moderation_reports
  for each row execute function campus_private.moderation_before_insert();

-- Live updates (alerts, chat) over Supabase Realtime; RLS decides who receives what.
alter publication supabase_realtime add table campus.notifications, campus.messages;

-- -----------------------------------------------------------------------------
-- Internal helpers: alerts and audit entries
-- -----------------------------------------------------------------------------
create or replace function campus_private.notify(
  recipient uuid, kind text, heading text, body text, target_link text,
  about_item uuid default null, about_claim uuid default null, matched uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into campus.notifications (recipient_id, type, title, message, link, item_id, claim_id, matched_item_id)
  values (recipient, kind, left(heading, 160), left(body, 500), target_link, about_item, about_claim, matched)
  on conflict do nothing
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function campus_private.audit(kind text, target_kind text, target uuid, what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into campus.audit_log (actor_id, actor_name, actor_role, action, target_type, target_id, summary)
  select caller.uid, coalesce(p.name, 'System'), coalesce(p.role, 'SYSTEM'), kind, target_kind, target, left(what, 300)
  from (select (select auth.uid()) as uid) caller
  left join campus.profiles p on p.id = caller.uid;
end;
$$;

-- Alert the reporter when a claim arrives.
create or replace function campus_private.claims_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target campus.items%rowtype;
begin
  select * into target from campus.items where id = new.item_id;
  perform campus_private.notify(
    target.reporter_id, 'CLAIM_RECEIVED', 'New claim on your report',
    format('%s says "%s" is theirs. Review the claim.', new.student_name, target.title),
    format('/items/%s/manage', target.id), target.id, new.id
  );
  return null;
end;
$$;
create trigger claims_after_insert after insert on campus.claims
  for each row execute function campus_private.claims_after_insert();

-- One unread "new message" alert per conversation is enough.
create or replace function campus_private.messages_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c campus.claims%rowtype;
  target campus.items%rowtype;
  recipient uuid;
  target_link text;
begin
  select * into c from campus.claims where id = new.claim_id;
  select * into target from campus.items where id = c.item_id;
  if new.sender_id = c.claimant_id then
    recipient := target.reporter_id;
    target_link := format('/items/%s/manage', target.id);
  else
    recipient := c.claimant_id;
    target_link := '/claims';
  end if;
  if recipient is null or recipient = new.sender_id then
    return null;
  end if;
  if not exists (
    select 1 from campus.notifications
    where recipient_id = recipient and type = 'MESSAGE_RECEIVED' and claim_id = c.id and read_at is null
  ) then
    perform campus_private.notify(
      recipient, 'MESSAGE_RECEIVED', 'New message',
      format('%s sent you a message about "%s".', new.sender_name, target.title),
      target_link, target.id, c.id
    );
  end if;
  return null;
end;
$$;
create trigger messages_after_insert after insert on campus.messages
  for each row execute function campus_private.messages_after_insert();

-- Deleting a report: close pending claims, resolve pending flags, log it.
-- (Alerts and photo rows cascade; storage files are removed by the client.)
create or replace function campus_private.items_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update campus.claims
    set status = 'REJECTED', decided_at = now(), decision_note = 'Report was removed.'
    where item_id = old.id and status = 'PENDING';
  update campus.moderation_reports
    set status = 'RESOLVED', resolved_by = (select auth.uid()), resolved_at = now(),
        resolution_note = coalesce(resolution_note, 'Post removed.'), item_deleted = true
    where item_id = old.id and status = 'PENDING';
  perform campus_private.audit('ITEM_DELETED', 'ITEM', old.id,
    format('Deleted %s report "%s"', lower(old.type), old.title));
  return old;
end;
$$;
create trigger items_before_delete before delete on campus.items
  for each row execute function campus_private.items_before_delete();

-- -----------------------------------------------------------------------------
-- Photo storage: public read, members upload into their own folder
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-item-images', 'campus-item-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "campus photos: members upload to own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'campus-item-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select campus_private.is_member())
  );
create policy "campus photos: owner or guard deletes" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'campus-item-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select campus_private.is_guard()))
  );
