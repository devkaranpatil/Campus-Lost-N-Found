-- Hosted Supabase projects grant EXECUTE on every new function to anon and
-- authenticated by default (local stacks don't), so the earlier
-- "revoke from public" left campus functions callable by signed-out visitors.
-- Start from nothing, then grant exactly what each role needs.

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('campus', 'campus_private')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn.signature);
  end loop;
end;
$$;

-- Future functions in these schemas start locked too.
alter default privileges in schema campus revoke execute on functions from anon, authenticated;
alter default privileges in schema campus_private revoke execute on functions from anon, authenticated;

-- Signed-out visitors: the public map and the chat helper's meaning search.
grant execute on function campus.map_summary(text, text, int) to anon, authenticated;
grant execute on function campus.match_items(extensions.vector, text, text, float, int) to anon, authenticated;

-- Signed-in users: app endpoints (each checks the caller's role/ownership itself).
grant execute on function campus.accept_claim(uuid) to authenticated;
grant execute on function campus.reject_claim(uuid, text) to authenticated;
grant execute on function campus.withdraw_claim(uuid) to authenticated;
grant execute on function campus.complete_handover(uuid, text) to authenticated;
grant execute on function campus.lookup_pickup(text) to authenticated;
grant execute on function campus.complete_pickup(text) to authenticated;
grant execute on function campus.set_item_status(uuid, text) to authenticated;
grant execute on function campus.renew_item(uuid) to authenticated;
grant execute on function campus.mark_at_desk(uuid) to authenticated;
grant execute on function campus.dispose_item(uuid, text, text) to authenticated;
grant execute on function campus.resolve_report(uuid, text, text, boolean) to authenticated;
grant execute on function campus.mark_thread_read(uuid) to authenticated;
grant execute on function campus.mark_all_notifications_read() to authenticated;
grant execute on function campus.list_users(text, text, boolean, int) to authenticated;
grant execute on function campus.user_history(uuid) to authenticated;
grant execute on function campus.set_user_role(uuid, text) to authenticated;
grant execute on function campus.set_user_suspension(uuid, boolean, text) to authenticated;
grant execute on function campus.export_my_data() to authenticated;
grant execute on function campus.guard_analytics(int) to authenticated;
grant execute on function campus.leave_campus() to authenticated;

-- Helpers that RLS policies and check constraints call as the requesting role.
-- campus_private is not exposed through the Data API, so these are not endpoints.
grant execute on function campus_private.item_categories() to anon, authenticated;
grant execute on function campus_private.campus_locations() to anon, authenticated;
grant execute on function campus_private.is_member() to anon, authenticated;
grant execute on function campus_private.is_guard() to anon, authenticated;
grant execute on function campus_private.owns_item(uuid) to authenticated;
grant execute on function campus_private.owns_claim(uuid) to authenticated;
grant execute on function campus_private.claim_party(uuid) to authenticated;
