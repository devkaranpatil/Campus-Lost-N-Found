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
