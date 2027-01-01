-- Deleting an account now deletes the login too.

-- The login used to stay because another app shared this project's auth. None does
-- any more, and leaving it behind kept the person's email address.
--
-- Someone could then sign up again with a fresh weekly limit, so leaving waits until
-- the last request is 7 days old. Requests keep student_ref, as before.
create or replace function campus.leave_campus() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  last_request timestamptz;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  -- The same lock as sending a request, so one can't slip in between.
  perform 1 from campus.profiles where id = uid for update;
  perform campus_private.prepare_account_deletion(uid);
  select max(created_at) into last_request from campus.requests where student_ref = uid;
  if last_request > now() - interval '7 days' then
    perform campus_private.fail('You sent a request this week. You can delete your account from '
      || to_char((last_request + interval '7 days') at time zone 'Asia/Kolkata', 'FMDD FMMonth, HH24:MI'));
  end if;
  -- Reports first, while the profile still exists (deleting a report writes
  -- an audit entry naming who did it).
  delete from campus.items where reporter_id = uid;
  -- Cascades to claims, messages, alerts, push subscriptions and saved contacts.
  delete from campus.profiles where id = uid;
  -- Cascades to sessions and linked Google or Facebook sign-ins.
  delete from auth.users where id = uid;
end;
$$;
