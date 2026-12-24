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
