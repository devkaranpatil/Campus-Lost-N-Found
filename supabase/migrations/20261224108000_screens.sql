-- =============================================================================
-- Reading functions for the student, guard, admin and principal screens.
-- Nothing here changes data, except that opening a case is still logged.
-- =============================================================================

-- What a finder may see about the items they handed in.
create function campus.my_receipts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'category', i.category, 'logged_at', i.received_at,
    'status', case when i.state = 'RETURNED' then 'Returned' when i.state = 'DISPOSED' then 'Closed' else 'Held' end)
    order by i.received_at desc), '[]'::jsonb)
  from campus.finder_receipts r join campus.desk_items i on i.id = r.item_id
  where r.finder_id = (select auth.uid())
$$;

-- As before, plus earlier decisions, a locked code, the student's record, and
-- whether this student handed the item in (a finder claiming it is a warning sign).
create or replace function campus.open_case(for_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r campus.requests%rowtype;
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  select * into r from campus.requests where id = for_request;
  if not found then perform campus_private.fail('Request not found'); end if;
  if r.student_ref = (select auth.uid()) then
    raise exception 'You can''t act on your own request' using errcode = '42501';
  end if;
  perform campus_private.record_event('CASE_OPENED', 'REQUEST', r.id);
  return jsonb_build_object(
    'request', to_jsonb(r),
    'code_locked', exists (select 1 from campus.request_codes c where c.request_id = r.id and c.locked_at is not null),
    'student', (select jsonb_build_object('requests', count(*), 'rejected', count(*) filter (where q.state = 'REJECTED'),
        'suspended', exists (select 1 from campus.profiles p where p.id = r.student_id and p.suspended_at is not null))
      from campus.requests q where q.student_ref = r.student_ref),
    'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from campus.request_messages m where m.request_id = r.id), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.id) from campus.request_notes n where n.request_id = r.id), '[]'),
    'decisions', coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from campus.decisions d where d.request_id = r.id), '[]'),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('state', m.state, 'source', m.source, 'strength', m.strength,
        'item', to_jsonb(i), 'description', d.description, 'marks', d.marks,
        'finder_is_student', exists (select 1 from campus.finder_receipts f where f.item_id = i.id and f.finder_id = r.student_id),
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
                   from campus.desk_item_photos p where p.item_id = i.id)) order by m.strength desc nulls last)
      from campus.request_matches m join campus.desk_items i on i.id = m.item_id
      join campus.desk_item_details d on d.item_id = i.id where m.request_id = r.id), '[]'));
end;
$$;

-- Items the matching service has not read yet ("Not matched yet").
create function campus.items_waiting_for_match() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('GUARD', 'ADMIN', 'PRINCIPAL');
  return coalesce((select jsonb_agg(i.id) from campus.desk_items i
    where i.state = 'HELD' and not exists (select 1 from campus_private.desk_item_embeddings e where e.item_id = i.id)), '[]'::jsonb);
end;
$$;

create function campus.desk_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('GUARD', 'ADMIN', 'PRINCIPAL');
  return jsonb_build_object(
    'high_value_categories', (select value from campus_private.settings where key = 'high_value_categories'),
    'disposal_after_days', campus_private.setting_int('disposal_after_days', 60),
    'collect_days', campus_private.setting_int('collect_days', 14));
end;
$$;

-- -----------------------------------------------------------------------------
-- People
-- -----------------------------------------------------------------------------
create or replace function campus.list_users(search text default null, role_filter text default null,
                                             suspended_only boolean default false, page int default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  page_size constant int := 25;
  this_page int := greatest(coalesce(page, 1), 1);
  pattern text := '%' || replace(replace(replace(coalesce(btrim(search), ''), '\', ''), '%', ''), '_', '\_') || '%';
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  return (
    with found as (
      select p.* from campus.profiles p
      where (p.name ilike pattern or p.email ilike pattern)
        and (role_filter is null or p.role = role_filter or (role_filter = 'STAFF' and p.role <> 'STUDENT'))
        and (not coalesce(suspended_only, false) or p.suspended_at is not null)
    ), shown as (
      select f.created_at, jsonb_build_object('id', f.id, 'name', f.name, 'email', f.email, 'role', f.role,
        'suspended_at', f.suspended_at, 'suspended_reason', f.suspended_reason, 'created_at', f.created_at,
        'requests', (select count(*) from campus.requests r where r.student_ref = f.id),
        'rejected_requests', (select count(*) from campus.requests r where r.student_ref = f.id and r.state = 'REJECTED')) as person
      from found f order by f.created_at desc limit page_size offset (this_page - 1) * page_size
    )
    select jsonb_build_object('users', coalesce((select jsonb_agg(person order by created_at desc) from shown), '[]'),
      'page', this_page, 'total', count(*), 'total_pages', greatest(ceil(count(*)::numeric / page_size)::int, 1))
    from found);
end;
$$;

create or replace function campus.user_history(user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  return jsonb_build_object('requests', coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'state', r.state, 'created_at', r.created_at) order by r.created_at desc)
    from campus.requests r where r.student_ref = user_history.user_id), '[]'::jsonb));
end;
$$;

-- -----------------------------------------------------------------------------
-- Campus model and numbers
-- -----------------------------------------------------------------------------
-- lost: requests, by where the student lost the item. found: items at the desk,
-- by where they were found. status_filter: OPEN (still live) or ALL.
create function campus.desk_heat(report_type text default null, status_filter text default 'OPEN', days int default null)
returns table (building_code text, floor_level int, area_id uuid, total bigint, lost bigint, found bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := case when coalesce(days, 0) > 0 then now() - make_interval(days => least(days, 3650)) else '-infinity' end;
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  return query
    select e.b, e.f, e.a, count(*), count(*) filter (where e.kind = 'LOST'), count(*) filter (where e.kind = 'FOUND')
    from (
      select 'LOST' as kind, r.building_code as b, r.floor_level as f, r.area_id as a from campus.requests r
        where r.created_at >= since and (status_filter = 'ALL'
          or r.state in ('NOT_AT_DESK', 'QUESTIONS', 'ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED'))
      union all
      select 'FOUND', i.building_code, i.floor_level, i.area_id from campus.desk_items i
        where i.received_at >= since and (status_filter = 'ALL' or i.state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED'))
    ) e
    where report_type is null or e.kind = report_type
    group by e.b, e.f, e.a;
end;
$$;

create function campus.custody_insights(weeks int default 8) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  span int := least(greatest(coalesce(weeks, 8), 1), 52);
  first_week date := date_trunc('week', now() - make_interval(weeks => span - 1))::date;
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  return jsonb_build_object(
    'items', (select count(*) from campus.desk_items),
    'at_desk', (select count(*) from campus.desk_items where state in ('HELD', 'RESERVED', 'DISPOSAL_PROPOSED')),
    'returned', (select count(*) from campus.desk_items where state = 'RETURNED'),
    'requests', (select count(*) from campus.requests),
    'waiting', (select count(*) from campus.requests where state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW')),
    'median_days_to_return', (select round((percentile_cont(0.5) within group (order by extract(epoch from returned_at - received_at) / 86400))::numeric, 1)
      from campus.desk_items where returned_at is not null),
    'hot_spots', coalesce((select jsonb_agg(jsonb_build_object('label', name, 'count', n) order by n desc) from (
      select b.name, count(*) n from campus.desk_items i join campus.buildings b on b.code = i.building_code group by b.name order by n desc limit 6) t), '[]'),
    'top_categories', coalesce((select jsonb_agg(jsonb_build_object('label', category, 'count', n) order by n desc) from (
      select category, count(*) n from campus.desk_items group by category order by n desc limit 6) t), '[]'),
    'weekly', (select jsonb_agg(jsonb_build_object('week_start', w.day,
        'requests', (select count(*) from campus.requests r where r.created_at >= w.day and r.created_at < w.day + 7),
        'items', (select count(*) from campus.desk_items i where i.received_at >= w.day and i.received_at < w.day + 7),
        'returned', (select count(*) from campus.desk_items i where i.returned_at >= w.day and i.returned_at < w.day + 7)) order by w.day)
      from (select first_week + 7 * g as day from generate_series(0, span - 1) g) w));
end;
$$;

-- -----------------------------------------------------------------------------
-- Oversight
-- -----------------------------------------------------------------------------
-- Everything recorded about one item, from intake to handover.
create function campus.trace_item(item_tag bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i campus.desk_items%rowtype;
  linked uuid[];
begin
  perform campus_private.require_role('PRINCIPAL');
  select * into i from campus.desk_items where tag = item_tag;
  if not found then return null; end if;
  select array_agg(distinct r.id) into linked from campus.requests r
    where r.item_id = i.id or exists (select 1 from campus.decisions d where d.request_id = r.id and d.item_id = i.id);
  return jsonb_build_object('item', to_jsonb(i),
    'description', (select description from campus.desk_item_details where item_id = i.id),
    'marks', (select marks from campus.desk_item_details where item_id = i.id),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
               from campus.desk_item_photos p where p.item_id = i.id),
    'finder', (select jsonb_build_object('receipt', f.code, 'name', f.finder_name, 'contact', f.finder_contact)
               from campus.finder_receipts f where f.item_id = i.id),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'student_name', r.student_name, 'state', r.state) order by r.created_at)
               from campus.requests r where r.id = any(linked)), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from campus.audit_events e
               where e.target_id = i.id or e.target_id = any(linked)), '[]'));
end;
$$;

-- The same flags, with the item or people they are about.
alter function campus.red_flags() rename to raw_flags;
alter function campus.raw_flags() set schema campus_private;
create function campus.red_flags() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform campus_private.require_role('PRINCIPAL');
  return coalesce((
    select jsonb_agg(f.flag || jsonb_build_object('tag', i.tag, 'subject', coalesce(
        'Item ' || i.tag || ': ' || i.title,
        (select p.name from campus.profiles p where p.id = (f.flag ->> 'target_id')::uuid)
          || coalesce(' and ' || (select p.name from campus.profiles p where p.id = (f.flag ->> 'other_id')::uuid), ''),
        (select r.student_name from campus.requests r where r.student_ref = (f.flag ->> 'target_id')::uuid order by r.created_at desc limit 1),
        'Someone who has left')) order by f.n)
    from jsonb_array_elements(campus_private.raw_flags()) with ordinality as f(flag, n)
    left join campus.desk_items i on i.id = (f.flag ->> 'target_id')::uuid), '[]'::jsonb);
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus.my_receipts()', 'campus.items_waiting_for_match()', 'campus.desk_settings()', 'campus.desk_heat(text,text,int)',
    'campus.custody_insights(int)', 'campus.trace_item(bigint)', 'campus.red_flags()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;
revoke execute on function campus_private.raw_flags() from public, anon, authenticated;

notify pgrst, 'reload schema';
