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
