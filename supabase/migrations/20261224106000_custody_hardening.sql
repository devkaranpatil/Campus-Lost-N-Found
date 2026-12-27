-- =============================================================================
-- Closes gaps a review found in the custody rules: staff acting on their own
-- request, leaving to erase history, cases skipping the principal, acting under
-- another name, unlogged steps, and items or requests that could get stuck.
-- =============================================================================

-- Changes part of an existing function. Stops the migration unless the old
-- text is there exactly as often as expected.
create function pg_temp.change(fn regprocedure, old_text text, new_text text, times int default 1) returns void
language plpgsql as $$
declare
  body text := replace(pg_get_functiondef(fn), chr(13), '');
begin
  old_text := replace(old_text, chr(13), '');
  if (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> times then
    raise exception '% does not contain the expected text: %', fn, old_text;
  end if;
  execute replace(body, old_text, replace(new_text, chr(13), ''));
end;
$$;

insert into campus_private.settings (key, value) values ('answer_days', '7');

-- -----------------------------------------------------------------------------
-- Blank text: whitespace and invisible characters don't count as an answer
-- -----------------------------------------------------------------------------
create function campus_private.is_blank(value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(value, '') !~ '[^\s\u200B-\u200F\u2060\uFEFF]'
$$;
create or replace function campus_private.clean_reason(why text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  clean text := btrim(coalesce(why, ''), E' \t\r\n');
begin
  if campus_private.is_blank(clean) or char_length(clean) not between 5 and 300 then
    raise exception 'Give a reason of 5 to 300 characters' using errcode = 'P0001';
  end if;
  return clean;
end;
$$;

-- -----------------------------------------------------------------------------
-- Who a request belongs to survives the account, so leaving can't reset limits
-- or erase history.
-- -----------------------------------------------------------------------------
alter table campus.requests add column student_ref uuid;
update campus.requests set student_ref = coalesce(student_id, id);
alter table campus.requests alter column student_ref set not null;
create index requests_student_ref_idx on campus.requests (student_ref, created_at desc);

create function campus_private.requests_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.student_ref := new.student_id;
  return new;
end;
$$;
create trigger requests_before_insert before insert on campus.requests
  for each row execute function campus_private.requests_before_insert();

-- The last word on separation of duties, whichever function makes the change.
create function campus_private.requests_before_move() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.student_ref = (select auth.uid()) and campus_private.is_staff() then
    raise exception 'You can''t act on your own request' using errcode = '42501';
  end if;
  if new.state = 'APPROVED' and exists (
    select 1 from campus.desk_items where id = new.item_id and logged_by = new.student_ref
  ) then
    raise exception 'This student logged the item, so they can''t claim it' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger requests_before_move before update of state on campus.requests
  for each row execute function campus_private.requests_before_move();

create or replace function campus_private.has_opened(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select campus_private.is_reviewer() and exists (
    select 1 from campus.audit_events
    where actor_id = (select auth.uid()) and action = 'CASE_OPENED' and target_id = target
  ) and not exists (
    select 1 from campus.requests where id = target and student_ref = (select auth.uid())
  )
$$;
select pg_temp.change('campus.open_case(uuid)',
  $t$  perform campus_private.record_event('CASE_OPENED'$t$,
  $t$  if r.student_ref = (select auth.uid()) then
    raise exception 'You can''t act on your own request' using errcode = '42501';
  end if;
  perform campus_private.record_event('CASE_OPENED'$t$);

select pg_temp.change('campus.appeal_request(uuid,text)',
  'campus_private.require_member()', 'campus_private.require_role(''STUDENT'')');
select pg_temp.change('campus.withdraw_request(uuid)',
  'campus_private.require_member()', 'campus_private.require_role(''STUDENT'')');

-- Becoming staff ends every old request, including the right to appeal.
select pg_temp.change('campus.set_user_role(uuid,text,text)',
  $t$  update campus.profiles set role = new_role where id = target.id;$t$,
  $t$  if new_role <> 'STUDENT' then
    update campus.requests set state = 'WITHDRAWN', close_reason = 'You joined the staff.', closed_at = now(), updated_at = now()
      where student_ref = target.id and state = 'NOT_AT_DESK';
    update campus.requests set appealed_at = now() where student_ref = target.id and state = 'REJECTED' and appealed_at is null;
  end if;
  update campus.profiles set role = new_role where id = target.id;$t$);

-- -----------------------------------------------------------------------------
-- Suspension: cases with the principal are the principal's to end
-- -----------------------------------------------------------------------------
select pg_temp.change('campus.set_user_suspension(uuid,boolean,text)',
  $t$  if suspend then
    update campus.profiles$t$,
  $t$  if suspend is null then perform campus_private.fail('Choose suspend or reinstate'); end if;
  if suspend and campus_private.my_role() <> 'PRINCIPAL' and exists (
    select 1 from campus.requests where student_ref = target.id and state in ('PRINCIPAL_REVIEW', 'APPROVED')
  ) then
    raise exception 'This student has a case with the principal or an approved item, so the principal must suspend them'
      using errcode = '42501';
  end if;
  if suspend then
    update campus.profiles$t$);

create or replace function campus_private.close_requests_of(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
begin
  for r in select * from campus.requests where student_ref = who
    and state in ('NOT_AT_DESK', 'QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED') order by id for update
  loop
    perform campus_private.close_request(r.id, 'WITHDRAWN', 'Account suspended.');
    perform campus_private.record_event('REQUEST_CLOSED', 'REQUEST', r.id, 'Account suspended',
      jsonb_build_object('state', r.state, 'item_id', r.item_id), jsonb_build_object('state', 'WITHDRAWN'));
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Names: staff can't rename themselves, and every change is logged
-- -----------------------------------------------------------------------------
create function campus_private.profiles_name_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id = (select auth.uid()) and old.role <> 'STUDENT' and old.role <> 'PRINCIPAL' then
    raise exception 'Ask the principal to change your name' using errcode = '42501';
  end if;
  perform campus_private.record_event('NAME_CHANGED', 'USER', new.id, null,
    jsonb_build_object('name', old.name), jsonb_build_object('name', new.name));
  return new;
end;
$$;
create trigger profiles_name_change before update of name on campus.profiles
  for each row when (old.name is distinct from new.name)
  execute function campus_private.profiles_name_change();

create function campus.rename_staff(user_id uuid, new_name text, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  why text := campus_private.clean_reason(rename_staff.reason);
begin
  perform campus_private.require_role('PRINCIPAL');
  update campus.profiles set name = btrim(new_name) where id = user_id and role <> 'STUDENT';
  if not found then perform campus_private.fail('Staff member not found'); end if;
  perform campus_private.record_event('STAFF_RENAMED', 'USER', user_id, why);
end;
$$;

-- -----------------------------------------------------------------------------
-- Decisions
-- -----------------------------------------------------------------------------
-- True once a case has gone to the principal for any reason but a plain rule.
create function campus_private.principal_involved(r campus.requests) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.appealed_at is not null or exists (
    select 1 from campus.decisions d where d.request_id = r.id and (d.level = 'PRINCIPAL' or d.outcome = 'ESCALATED')
  )
$$;

select pg_temp.change('campus.admin_decide(uuid,text,uuid,text)',
  $t$    perform campus_private.close_request(r.id, 'REJECTED', why);$t$,
  $t$    if campus_private.principal_involved(r) then
      perform campus_private.send_to_principal(r, null, 'An admin recommends rejecting this case');
      return 'PRINCIPAL_REVIEW';
    end if;
    perform campus_private.close_request(r.id, 'REJECTED', why);$t$);
select pg_temp.change('campus.admin_decide(uuid,text,uuid,text)',
  $t$    when item.high_value then 'High-value item'$t$,
  $t$    when item.high_value then 'High-value item'
    when campus_private.principal_involved(r) then 'You asked to see this case again'$t$);

select pg_temp.change('campus.principal_decide(uuid,text,uuid,text)',
  $t$d.level = 'ADMIN') then$t$, $t$d.level = 'ADMIN')
     and action is distinct from 'SEND_BACK' then$t$);
select pg_temp.change('campus.principal_decide(uuid,text,uuid,text)',
  $t$  item := campus_private.releasable_item(r, coalesce(for_item, r.item_id));$t$,
  $t$  if r.item_id is not null and for_item is distinct from r.item_id and for_item is not null then
    perform campus_private.fail('An admin reviewed a different item. Send it back to change the item');
  end if;
  item := campus_private.releasable_item(r, coalesce(for_item, r.item_id));$t$);

select pg_temp.change('campus.decide_correction(uuid,boolean,text)',
  $t$  if approve then
    select * into item$t$,
  $t$  if approve is null then perform campus_private.fail('Approve or refuse'); end if;
  if approve then
    select * into item$t$);

select pg_temp.change('campus.send_request_message(uuid,text)',
  $t$  if r.student_id = uid then
    if r.state$t$,
  $t$  if campus_private.is_blank(send_request_message.body) then perform campus_private.fail('Write a message first'); end if;
  if r.student_id = uid and me <> 'STUDENT' then
    raise exception 'You can''t act on your own request' using errcode = '42501';
  end if;
  if r.student_id = uid then
    if r.state$t$);

select pg_temp.change('campus_private.check_release(bigint,text)',
  $t$  select * into c from campus.request_codes$t$,
  $t$  if item.state <> 'RESERVED' then
    return jsonb_build_object('ok', false, 'message', 'No approved collection for this item');
  end if;
  select * into c from campus.request_codes$t$);

-- -----------------------------------------------------------------------------
-- Matching: an owner who asks while the item is promised to someone else,
-- missing, or about to be disposed of must still be heard.
-- -----------------------------------------------------------------------------
select pg_temp.change('campus_private.match_strength(campus.requests,campus.desk_items)',
  $t$i.state = 'HELD'$t$, $t$i.state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED', 'MISSING')$t$);
-- One at a time, so a request and an item arriving together always see each other.
select pg_temp.change('campus.service_store_desk_embedding(uuid,extensions.vector)',
  $t$  select * into item from campus.desk_items where id = for_item;$t$,
  $t$  perform pg_advisory_xact_lock(hashtextextended('campus.matching', 0));
  select * into item from campus.desk_items where id = for_item;$t$);
select pg_temp.change('campus.service_submit_request(uuid,jsonb,extensions.vector)',
  'student_id = who.id', 'student_ref = who.id', 2);
select pg_temp.change('campus.service_submit_request(uuid,jsonb,extensions.vector)',
  $t$  insert into campus_private.request_embeddings$t$,
  $t$  perform pg_advisory_xact_lock(hashtextextended('campus.matching', 0));
  insert into campus_private.request_embeddings$t$);
select pg_temp.change('campus.service_submit_request(uuid,jsonb,extensions.vector)',
  $t$campus_private.match_strength(r, i) as strength from campus.desk_items i where i.state = 'HELD'$t$,
  $t$campus_private.match_strength(r, i) as strength from campus.desk_items i
        where i.state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED', 'MISSING')$t$);
select pg_temp.change('campus.service_submit_request(uuid,jsonb,extensions.vector)',
  $t$  if found then
    perform campus_private.start_questions(r.id);$t$,
  $t$  perform campus_private.record_event('REQUEST_SENT', 'REQUEST', r.id, null, null, jsonb_build_object('student_id', who.id));
  if exists (select 1 from campus.request_matches where request_id = r.id) then
    perform campus_private.start_questions(r.id);
    perform campus_private.notify_role('PRINCIPAL', 'OVERSIGHT', 'Another student asked about an item',
        format('A new request may be about item %s, which is %s.', i.tag,
          case i.state when 'RESERVED' then 'approved for someone else' when 'MISSING' then 'missing' else 'waiting for disposal' end),
        format('/principal/cases/%s', r.id))
      from campus.request_matches m join campus.desk_items i on i.id = m.item_id
      where m.request_id = r.id and i.state <> 'HELD';$t$);

select pg_temp.change('campus.decide_disposal(uuid,boolean,text)',
  $t$  update campus.disposals set approved$t$,
  $t$  if approve and exists (select 1 from campus.request_matches m join campus.requests r on r.id = m.request_id
      where m.item_id = d.item_id and m.state <> 'RULED_OUT' and r.state in ('QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW')) then
    perform campus_private.fail('A student''s request for this item is still open');
  end if;
  update campus.disposals set approved$t$);

-- -----------------------------------------------------------------------------
-- Photos must already be uploaded, so they can't be added or swapped later
-- -----------------------------------------------------------------------------
select pg_temp.change('campus.log_desk_item(text,text,text,text,int,uuid,text,boolean,text,text,text,text[])',
  'if cardinality(photo_paths) not between', 'if coalesce(cardinality(photo_paths), 0) not between');
select pg_temp.change('campus.log_desk_item(text,text,text,text,int,uuid,text,boolean,text,text,text,text[])',
  $t$  insert into campus.desk_items ($t$,
  $t$  if exists (select 1 from unnest(photo_paths) path where not exists (
      select 1 from storage.objects o where o.bucket_id = 'campus-desk-photos' and o.name = path)) then
    perform campus_private.fail('Upload the photos before logging the item');
  end if;
  insert into campus.desk_items ($t$);

-- -----------------------------------------------------------------------------
-- Stock counts name whoever made each mark
-- -----------------------------------------------------------------------------
alter table campus.stock_count_lines
  add column marked_by uuid references campus.profiles (id) on delete set null,
  add column marked_at timestamptz;
create or replace function campus.mark_counted(for_count uuid, for_item uuid, is_present boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_role('ADMIN');
begin
  if is_present is null then perform campus_private.fail('Mark the item as present or missing'); end if;
  update campus.stock_count_lines l set present = is_present, marked_by = uid, marked_at = now()
    from campus.stock_counts c
    where c.id = l.count_id and c.finished_at is null and l.count_id = for_count and l.item_id = for_item;
  if not found then perform campus_private.fail('That item isn''t in an open count'); end if;
  perform campus_private.record_event('ITEM_COUNTED', 'ITEM', for_item, null, null,
    jsonb_build_object('count_id', for_count, 'present', is_present));
end;
$$;

-- -----------------------------------------------------------------------------
-- Deadlines: also close requests whose questions were never answered
-- -----------------------------------------------------------------------------
create or replace function campus_private.run_custody_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
  closed int := 0;
begin
  for r in
    select * from campus.requests
    where (state = 'NOT_AT_DESK' and watch_until < now())
       or (state = 'APPROVED' and collect_by < now())
       or (state = 'QUESTIONS' and updated_at < now() - make_interval(days => campus_private.setting_int('answer_days', 7)))
    order by id for update skip locked
  loop
    perform campus_private.close_request(r.id, 'EXPIRED', case r.state
      when 'APPROVED' then 'Not collected in time.'
      when 'QUESTIONS' then 'The questions were not answered in time.'
      else 'Nothing matching was handed in.' end);
    perform campus_private.record_event('REQUEST_EXPIRED', 'REQUEST', r.id, null, jsonb_build_object('state', r.state));
    perform campus_private.tell_student(r, case r.state
      when 'APPROVED' then 'The time to collect your item has passed. Send a new request if you still need it.'
      when 'QUESTIONS' then 'Your request closed because the questions were not answered. You can send a new one.'
      else 'Nothing matching was handed in for 60 days, so your request has closed.' end);
    closed := closed + 1;
  end loop;
  return jsonb_build_object('closed', closed);
end;
$$;

select pg_temp.change('campus.red_flags()',
  $t$select 'MANY_REQUESTS', student_id, null, count(*) from campus.requests
        where student_id is not null and created_at$t$,
  $t$select 'MANY_REQUESTS', student_ref, null, count(*) from campus.requests
        where created_at$t$);
select pg_temp.change('campus.red_flags()', 'group by student_id having', 'group by student_ref having');

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.is_blank(text)', 'campus_private.requests_before_insert()', 'campus_private.requests_before_move()',
    'campus_private.profiles_name_change()', 'campus_private.principal_involved(campus.requests)', 'campus.rename_staff(uuid,text,text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus.rename_staff(uuid, text, text) to authenticated;

-- Every migration can run in one session, so the helper must not outlive this file.
drop function pg_temp.change(regprocedure, text, text, int);

notify pgrst, 'reload schema';
