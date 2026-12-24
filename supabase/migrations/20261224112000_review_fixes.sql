-- Fixes from the review of the whole custody branch.

-- Edits one function in place, and stops if the text is not there.
create function pg_temp.change(fn regprocedure, old_text text, new_text text) returns void
language plpgsql as $$
declare
  body text := replace(pg_get_functiondef(fn), chr(13), '');
begin
  old_text := replace(old_text, chr(13), '');
  if (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> 1 then
    raise exception '% does not contain the expected text once: %', fn, old_text;
  end if;
  execute replace(body, old_text, replace(new_text, chr(13), ''));
end;
$$;

-- -----------------------------------------------------------------------------
-- An old claim must not show an item the college now holds: its description and
-- photos are what an admin checks the student's answers against. The student
-- still sees the claim itself.
-- -----------------------------------------------------------------------------
create or replace function campus_private.claimed_item(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.claims where item_id = target and claimant_id = (select auth.uid()))
    and not exists (select 1 from campus.desk_items where moved_from = target)
$$;
create or replace function campus_private.can_view_old_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(path, '/', 1) = (select auth.uid())::text
    or (select campus_private.is_reviewer())
    or ((select campus_private.is_staff()) and campus_private.is_held_photo(path))
    or campus_private.can_view_desk_photo(path)
    or exists (select 1 from campus.item_images g where g.storage_path = path and campus_private.claimed_item(g.item_id))
$$;

-- -----------------------------------------------------------------------------
-- Reviewers are told when a student replies: one unread alert per case. The
-- case keeps its place in the queue, so writing again doesn't move it back.
-- -----------------------------------------------------------------------------
select pg_temp.change('campus.send_request_message(uuid,text)',
  $t$  elsif r.state = 'QUESTIONS' then
    select prompt$t$,
  $t$  elsif r.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW') then
    perform campus_private.notify(p.id, 'MESSAGE_RECEIVED', 'New message', 'A student replied in a verification chat.', l.link)
      from campus.profiles p, (select format('/%s/cases/%s', case r.state when 'ADMIN_REVIEW' then 'admin' else 'principal' end, r.id) as link) l
      where p.role = case r.state when 'ADMIN_REVIEW' then 'ADMIN' else 'PRINCIPAL' end and p.suspended_at is null
        and not exists (select 1 from campus.notifications n where n.recipient_id = p.id and n.type = 'MESSAGE_RECEIVED'
                        and n.link = l.link and n.read_at is null);
  elsif r.state = 'QUESTIONS' then
    select prompt$t$);

-- -----------------------------------------------------------------------------
-- A trace includes every request that was compared with the item, so rejected
-- students show up too, and the links and rule-outs that name it.
-- -----------------------------------------------------------------------------
select pg_temp.change('campus.trace_item(bigint)',
  $t$or exists (select 1 from campus.decisions d where d.request_id = r.id and d.item_id = i.id);$t$,
  $t$or exists (select 1 from campus.decisions d where d.request_id = r.id and d.item_id = i.id)
      or exists (select 1 from campus.request_matches m where m.request_id = r.id and m.item_id = i.id);$t$);
select pg_temp.change('campus.trace_item(bigint)',
  $t$or e.target_id = any(linked)), '[]'));$t$,
  $t$or e.target_id = any(linked) or e.new_values ->> 'item_id' = i.id::text), '[]'));$t$);

-- -----------------------------------------------------------------------------
-- The queue is searched in the database, so its limit of 200 can't hide a match
-- -----------------------------------------------------------------------------
drop function campus.review_queue(boolean);
create function campus.review_queue(show_closed boolean default false, search text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  wanted text := lower(btrim(coalesce(review_queue.search, '')));
begin
  perform campus_private.require_role('ADMIN', 'PRINCIPAL');
  -- Open cases: longest waiting first. Closed requests: newest first.
  return coalesce((select jsonb_agg(q.row_data order by q.place) from (
    select case when show_closed then -extract(epoch from r.created_at) else extract(epoch from r.updated_at) end as place,
      jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category, 'location', r.location,
        'lost_on', r.lost_on, 'state', r.state, 'principal_because', r.principal_because, 'appealed', r.appealed_at is not null,
        'updated_at', r.updated_at) as row_data
    from campus.requests r
    where ((show_closed and r.state = 'NOT_AT_DESK')
        or (not show_closed and r.state in ('ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED')))
      and strpos(lower(concat_ws(' ', r.title, r.category, r.location)), wanted) > 0
    order by 1 limit 200) q), '[]'::jsonb);
end;
$$;
revoke execute on function campus.review_queue(boolean, text) from public, anon, authenticated;
grant execute on function campus.review_queue(boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- The data download holds everything the page promises
-- -----------------------------------------------------------------------------
select pg_temp.change('campus.my_request(uuid)',
  $t$'lost_on', r.lost_on,$t$,
  $t$'lost_on', r.lost_on, 'roll_number', r.roll_number, 'contact_number', r.contact_number,$t$);
create or replace function campus.export_my_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select campus_private.export_old_data() || jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(campus.my_request((r ->> 'id')::uuid)), '[]') from jsonb_array_elements(campus.my_requests()) r),
    'receipts', campus.my_receipts(),
    'request_messages', (select coalesce(jsonb_agg(jsonb_build_object('body', m.body, 'created_at', m.created_at) order by m.id), '[]')
                         from campus.request_messages m where m.sender_id = (select auth.uid())))
$$;

-- -----------------------------------------------------------------------------
-- An item stays at the desk while a rejected student can still appeal
-- -----------------------------------------------------------------------------
create function campus_private.can_still_appeal_for(item uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.request_matches m join campus.requests r on r.id = m.request_id
    where m.item_id = item and m.state <> 'RULED_OUT' and r.state = 'REJECTED' and r.appealed_at is null
      and r.student_id is not null
      and r.closed_at >= now() - make_interval(days => campus_private.setting_int('appeal_days', 7)))
$$;
revoke execute on function campus_private.can_still_appeal_for(uuid) from public, anon, authenticated;
select pg_temp.change('campus.propose_disposal(uuid,text,text,text)',
  $t$  insert into campus.disposals$t$,
  $t$  if campus_private.can_still_appeal_for(item.id) then
    perform campus_private.fail('A student can still appeal about this item');
  end if;
  insert into campus.disposals$t$);
select pg_temp.change('campus.decide_disposal(uuid,boolean,text)',
  $t$  update campus.disposals set approved$t$,
  $t$  if approve and campus_private.can_still_appeal_for(d.item_id) then
    perform campus_private.fail('A student can still appeal about this item');
  end if;
  update campus.disposals set approved$t$);

-- Every migration can run in one session, so the helper must not outlive this file.
drop function pg_temp.change(regprocedure, text, text);

notify pgrst, 'reload schema';
