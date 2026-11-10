-- =============================================================================
-- Heat by place for the 3D campus model, and the two functions that used the
-- old location names.
-- =============================================================================

drop function campus.map_summary(text, text, int);

-- Reports per (building, floor, area). The frontend rolls these up to floors
-- and buildings. Runs as the caller: reports are publicly readable.
-- status_filter: OPEN, CLAIMED, RETURNED, ARCHIVED or ALL.
create or replace function campus.campus_heat(report_type text default null, status_filter text default 'OPEN', days int default null)
returns table (building_code text, floor_level int, area_id uuid, total bigint, lost bigint, found bigint)
language sql stable security invoker set search_path = '' as $$
  select i.building_code, i.floor_level, i.area_id,
         count(*) as total,
         count(*) filter (where i.type = 'LOST') as lost,
         count(*) filter (where i.type = 'FOUND') as found
  from campus.items i
  where (report_type is null or i.type = report_type)
    and (status_filter = 'ALL' or i.status = status_filter)
    and (days is null or days <= 0 or i.created_at >= now() - make_interval(days => least(days, 3650)))
  group by i.building_code, i.floor_level, i.area_id
$$;
revoke execute on function campus.campus_heat(text, text, int) from public;
grant execute on function campus.campus_heat(text, text, int) to anon, authenticated;

-- Same as before except hot_spots, which now groups by building.
create or replace function campus.guard_analytics(weeks int default 8) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  span int := greatest(weeks, 1);
  first_week date := date_trunc('week', now() - make_interval(weeks => span - 1))::date;
begin
  perform campus_private.require_guard();
  return jsonb_build_object(
    'total', (select count(*) from campus.items),
    'returned', (select count(*) from campus.items where status = 'RETURNED'),
    'return_rate', (select coalesce(round(100.0 * count(*) filter (where status = 'RETURNED') / nullif(count(*), 0)), 0) from campus.items),
    'median_days_to_return', (select round((percentile_cont(0.5) within group (order by extract(epoch from returned_at - created_at) / 86400))::numeric, 1)
                              from campus.items where returned_at is not null),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from campus.items group by status) s), '{}'),
    'hot_spots', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'count', n) order by n desc)
                           from (select coalesce(b.name, 'Not placed') as label, count(*) n
                                 from campus.items i
                                 left join campus.buildings b on b.code = i.building_code
                                 group by 1 order by n desc limit 6) l), '[]'),
    'top_categories', coalesce((select jsonb_agg(jsonb_build_object('label', category, 'count', n) order by n desc)
                                from (select category, count(*) n from campus.items group by category order by n desc limit 6) c), '[]'),
    'weekly', (select jsonb_agg(jsonb_build_object(
                 'week_start', w.week_start,
                 'lost', (select count(*) from campus.items i where i.type = 'LOST' and i.created_at >= w.week_start and i.created_at < w.week_start + 7),
                 'found', (select count(*) from campus.items i where i.type = 'FOUND' and i.created_at >= w.week_start and i.created_at < w.week_start + 7),
                 'returned', (select count(*) from campus.items i where i.returned_at >= w.week_start and i.returned_at < w.week_start + 7)
               ) order by w.week_start)
               from (select (first_week + 7 * g)::date as week_start from generate_series(0, span - 1) g) w),
    'pending_flags', (select count(*) from campus.moderation_reports where status = 'PENDING')
  );
end;
$$;

-- Same as before except the same-place boost, which now compares buildings.
-- "Not sure / somewhere else" and unplaced old reports earn no boost.
create or replace function campus_private.create_match_alerts(target_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me campus.items%rowtype;
  my_vec extensions.vector(384);
  threshold float := coalesce((select (value #>> '{}')::float from campus_private.settings where key = 'match_threshold'), 0.83);
  candidate record;
  strength float;
  lost_id uuid; lost_title text; lost_owner uuid;
  found_id uuid; found_title text;
  created int := 0;
begin
  select * into me from campus.items where id = target_id;
  select embedding into my_vec from campus_private.item_embeddings where item_id = target_id;
  if me.id is null or my_vec is null or me.status <> 'OPEN' then return 0; end if;

  for candidate in
    select i.id, i.title, i.reporter_id, i.building_code, i.item_date,
           1 - (e.embedding operator(extensions.<=>) my_vec) as similarity
    from campus_private.item_embeddings e
    join campus.items i on i.id = e.item_id
    where i.status = 'OPEN' and i.type <> me.type and i.category = me.category and i.reporter_id <> me.reporter_id
    order by e.embedding operator(extensions.<=>) my_vec
    limit 50
  loop
    strength := candidate.similarity
      + case when me.building_code is not null and me.building_code <> 'OTHER'
                  and candidate.building_code = me.building_code then 0.03 else 0 end
      + case when abs(candidate.item_date - me.item_date) <= 14 then 0.02 else 0 end;
    continue when strength < threshold;

    if me.type = 'LOST' then
      lost_id := me.id; lost_title := me.title; lost_owner := me.reporter_id;
      found_id := candidate.id; found_title := candidate.title;
    else
      lost_id := candidate.id; lost_title := candidate.title; lost_owner := candidate.reporter_id;
      found_id := me.id; found_title := me.title;
    end if;
    if campus_private.notify(lost_owner, 'MATCH_FOUND', 'Possible match found',
         format('A found report for "%s" may match your lost item "%s".', found_title, lost_title),
         format('/items/%s', found_id), found_id, null, lost_id) is not null then
      created := created + 1;
    end if;
  end loop;
  return created;
end;
$$;

notify pgrst, 'reload schema';
