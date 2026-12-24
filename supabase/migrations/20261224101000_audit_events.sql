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
