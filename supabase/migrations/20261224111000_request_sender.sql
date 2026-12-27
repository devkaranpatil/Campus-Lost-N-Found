-- Requests arrive through an Edge Function, so the log named "System" as the
-- sender. The entry is now written as the student.
create function campus_private.record_event_as(
  person uuid, what text, target_kind text, target uuid, after_values jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  claims text := current_setting('request.jwt.claims', true);
  sub text := current_setting('request.jwt.claim.sub', true);
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', person)::text, true),
    set_config('request.jwt.claim.sub', person::text, true);
  perform campus_private.record_event(what, target_kind, target, null, null, after_values);
  perform set_config('request.jwt.claims', coalesce(claims, ''), true),
    set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
end;
$$;
revoke execute on function campus_private.record_event_as(uuid, text, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

do $$
declare
  body text := pg_get_functiondef('campus.service_submit_request(uuid,jsonb,extensions.vector)'::regprocedure);
  old_text text := 'campus_private.record_event(''REQUEST_SENT'', ''REQUEST'', r.id, null, null, ';
begin
  if position(old_text in body) = 0 then raise exception 'service_submit_request does not contain the expected text'; end if;
  execute replace(body, old_text, 'campus_private.record_event_as(who.id, ''REQUEST_SENT'', ''REQUEST'', r.id, ');
end;
$$;
