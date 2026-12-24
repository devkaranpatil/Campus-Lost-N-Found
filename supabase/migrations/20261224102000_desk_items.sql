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
