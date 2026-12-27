-- =============================================================================
-- The switchover. Items already at the desk become the college's items; the
-- old reports, claims and messages become a private, read-only archive.
-- Deploy this together with the new frontend and Edge Functions.
-- =============================================================================

-- A few old reports were never given a building. An admin corrects those.
alter table campus.desk_items
  alter column building_code drop not null,
  add constraint desk_items_have_a_place check (building_code is not null or moved_from is not null);

-- Moves items and tells people. Safe to run again: a moved item is skipped.
create function campus_private.run_switchover() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  old campus.items%rowtype;
  item campus.desk_items%rowtype;
  intake record;
  receipt text;
  person record;
  moved int := 0;
  told int := 0;
  unfinished int;
begin
  select count(*) into unfinished
  from campus.claims c join campus.items i on i.id = c.item_id
  where c.status = 'ACCEPTED' and c.completed_at is null
    and i.custody = 'AT_DESK' and i.status <> 'RETURNED' and i.disposed_at is null;
  if unfinished > 0 then
    raise exception 'Finish or reject the % accepted claim(s) on items at the desk first', unfinished using errcode = 'P0001';
  end if;

  -- Everything physically at the desk, whatever its old status says.
  for old in
    select * from campus.items i
    where i.type = 'FOUND' and i.custody = 'AT_DESK' and i.status <> 'RETURNED' and i.disposed_at is null
      and not exists (select 1 from campus.desk_items d where d.moved_from = i.id)
    order by coalesce(i.desk_received_at, i.created_at)
  loop
    -- Whoever took it in must not approve its release later.
    select a.actor_id, nullif(a.actor_name, '') as actor_name into intake
      from campus.audit_log a where a.target_id = old.id and a.action = 'ITEM_AT_DESK' order by a.id desc limit 1;
    insert into campus.desk_items (title, category, building_code, floor_level, area_id, location, high_value, received_at, logged_by, logged_by_name, moved_from)
    values (old.title, old.category, old.building_code, old.floor_level, old.area_id, old.location, campus_private.is_high_value(old.category),
      coalesce(old.desk_received_at, old.created_at),
      (select id from campus.profiles where id = intake.actor_id), coalesce(intake.actor_name, 'the old app'), old.id)
    returning * into item;
    insert into campus.desk_item_details (item_id, description, marks)
      values (item.id, old.description, coalesce((
        select btrim(concat_ws(' ', old.verification_question, s.verification_secret)) from campus.item_secrets s where s.item_id = old.id), ''));
    insert into campus.desk_item_photos (item_id, bucket, storage_path, position)
      select item.id, 'campus-item-images', g.storage_path, g.position from campus.item_images g where g.item_id = old.id;
    receipt := campus_private.random_code(8);
    insert into campus.finder_receipts (item_id, code, finder_name, finder_contact, finder_id)
      values (item.id, receipt, left(old.reporter_name, 80), left(old.contact_info, 120), old.reporter_id);
    perform campus_private.notify(old.reporter_id, 'FINDER_RECEIPT', 'Your receipt for an item you handed in',
      format('The college now holds "%s". Your receipt code is %s.', old.title, receipt), '/receipts');
    perform campus_private.record_event('ITEM_MOVED', 'ITEM', item.id, null, null, jsonb_build_object(
      'tag', item.tag, 'title', item.title, 'category', item.category, 'location', item.location, 'high_value', item.high_value, 'old_report', old.id));
    moved := moved + 1;
  end loop;

  -- One alert per person and kind, naming what it is about.
  for person in
    select i.reporter_id as id, i.type, left(string_agg(format('"%s"', i.title), ', ' order by i.created_at desc), 250) as titles
    from campus.items i join campus.profiles p on p.id = i.reporter_id
    where i.status in ('OPEN', 'CLAIMED') and (i.type = 'LOST' and p.role = 'STUDENT' or i.type = 'FOUND' and i.custody = 'WITH_REPORTER')
    group by i.reporter_id, i.type
  loop
    if person.type = 'LOST' then
      perform campus_private.notify(person.id, 'REQUEST_UPDATE', 'Ask the guard desk about your lost item',
        format('CampusFind has changed: the college now looks after found items. Send a new request for %s.', person.titles), '/ask');
    else
      perform campus_private.notify(person.id, 'REQUEST_UPDATE', 'Take the item you found to the guard desk',
        format('CampusFind has changed: found items are kept at the guard desk. Please hand in %s and ask for a receipt.', person.titles), '/earlier');
    end if;
    told := told + 1;
  end loop;
  for person in
    select c.claimant_id as id, left(string_agg(format('"%s"', c.item_title), ', ' order by c.created_at desc), 250) as titles
    from campus.claims c join campus.profiles p on p.id = c.claimant_id
    where p.role = 'STUDENT' and c.completed_at is null and c.status in ('PENDING', 'ACCEPTED')
    group by c.claimant_id
  loop
    perform campus_private.notify(person.id, 'REQUEST_UPDATE', 'Your claim needs a new request',
      format('CampusFind has changed: the college now checks who owns an item. Send a new request for %s.', person.titles), '/ask');
    told := told + 1;
  end loop;
  return jsonb_build_object('moved', moved, 'told', told);
end;
$$;
revoke execute on function campus_private.run_switchover() from public, anon, authenticated;

select campus_private.run_switchover();

-- -----------------------------------------------------------------------------
-- The archive: involved people and reviewers read, nobody writes
-- -----------------------------------------------------------------------------
create function campus_private.claimed_item(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.claims where item_id = target and claimant_id = (select auth.uid()))
$$;

do $$
declare
  p record;
begin
  for p in select policyname, tablename from pg_policies
    where schemaname = 'campus' and tablename in ('items', 'item_secrets', 'item_images', 'claims', 'claim_codes', 'messages', 'moderation_reports', 'audit_log')
  loop
    execute format('drop policy %I on campus.%I', p.policyname, p.tablename);
  end loop;
end;
$$;
revoke all on campus.items, campus.item_secrets, campus.item_images, campus.claims, campus.claim_codes,
  campus.messages, campus.moderation_reports, campus.audit_log from anon, authenticated;
grant select on campus.items, campus.item_secrets, campus.item_images, campus.claims,
  campus.messages, campus.moderation_reports, campus.audit_log to authenticated;

create policy "old items: involved or reviewer reads" on campus.items for select to authenticated
  using (reporter_id = (select auth.uid()) or campus_private.claimed_item(id) or (select campus_private.is_reviewer()));
create policy "old secrets: reporter or reviewer reads" on campus.item_secrets for select to authenticated
  using (campus_private.owns_item(item_id) or (select campus_private.is_reviewer()));
create policy "old images: involved or reviewer reads" on campus.item_images for select to authenticated
  using (campus_private.owns_item(item_id) or campus_private.claimed_item(item_id) or (select campus_private.is_reviewer()));
create policy "old claims: involved or reviewer reads" on campus.claims for select to authenticated
  using (claimant_id = (select auth.uid()) or campus_private.owns_item(item_id) or (select campus_private.is_reviewer()));
create policy "old messages: involved or reviewer reads" on campus.messages for select to authenticated
  using (campus_private.claim_party(claim_id) is not null or (select campus_private.is_reviewer()));
create policy "old flags: sender or reviewer reads" on campus.moderation_reports for select to authenticated
  using (reported_by = (select auth.uid()) or (select campus_private.is_reviewer()));
create policy "old activity: reviewers read" on campus.audit_log for select to authenticated
  using ((select campus_private.is_reviewer()));

alter publication supabase_realtime drop table campus.messages;

-- -----------------------------------------------------------------------------
-- The old photo bucket becomes private
-- -----------------------------------------------------------------------------
update storage.buckets set public = false where id = 'campus-item-images';
drop policy "campus photos: members upload to own folder" on storage.objects;
drop policy "campus photos: owner or guard deletes" on storage.objects;

create function campus_private.is_held_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from campus.desk_item_photos where storage_path = path)
$$;
create function campus_private.can_view_old_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(path, '/', 1) = (select auth.uid())::text
    or (select campus_private.is_reviewer())
    or ((select campus_private.is_staff()) and campus_private.is_held_photo(path))
    or campus_private.can_view_desk_photo(path)
    or exists (select 1 from campus.item_images g join campus.claims c on c.item_id = g.item_id
               where g.storage_path = path and c.claimant_id = (select auth.uid()))
$$;
create policy "old photos: involved people and staff view" on storage.objects for select to authenticated
  using (bucket_id = 'campus-item-images' and campus_private.can_view_old_photo(name));
-- People can still remove their own old photos, but not evidence the college holds.
create policy "old photos: owner removes unless held" on storage.objects for delete to authenticated
  using (bucket_id = 'campus-item-images' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not campus_private.is_held_photo(name));

-- -----------------------------------------------------------------------------
-- Old functions are closed, not dropped
-- -----------------------------------------------------------------------------
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus' and p.proname in (
      'accept_claim', 'reject_claim', 'withdraw_claim', 'complete_handover', 'lookup_pickup', 'complete_pickup',
      'set_item_status', 'renew_item', 'mark_at_desk', 'dispose_item', 'resolve_report', 'mark_thread_read',
      'map_summary', 'campus_heat', 'guard_analytics', 'match_items', 'service_store_embedding')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', fn);
  end loop;
end;
$$;
revoke execute on function campus_private.claimed_item(uuid), campus_private.is_held_photo(text), campus_private.can_view_old_photo(text)
  from public, anon, authenticated;
grant execute on function campus_private.claimed_item(uuid), campus_private.is_held_photo(text), campus_private.can_view_old_photo(text) to authenticated;

-- The job may already be gone, and unscheduling a missing job is an error.
select cron.unschedule(jobname) from cron.job where jobname = 'campus-expiry-sweep';

notify pgrst, 'reload schema';
