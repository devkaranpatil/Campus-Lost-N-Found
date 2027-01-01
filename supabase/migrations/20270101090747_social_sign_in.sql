-- Sign-in with Google, Facebook and Apple.

-- The college email rule applied only to sign-ups from the app's own form, which
-- send app = campus. Google, Facebook and Apple sign-ups can't send that, and only
-- this app offers them, so they now follow the same rule.
create or replace function campus_private.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  allowed jsonb := (select value from campus_private.settings where key = 'allowed_email_domains');
  email_domain text := lower(split_part(event -> 'user' ->> 'email', '@', 2));
  from_form boolean := coalesce(event -> 'user' -> 'user_metadata' ->> 'app', '') = 'campus';
  from_provider boolean := coalesce(event -> 'user' -> 'app_metadata' ->> 'provider', '') in ('google', 'facebook', 'apple');
begin
  if not (from_form or from_provider)
     or allowed is null or jsonb_array_length(allowed) = 0
     or allowed ? coalesce(email_domain, '') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 400,
    'message', 'Please register with your campus email address'
  ));
end;
$$;

-- Someone who only uses Google, Facebook or Apple has no password, so the app can't
-- ask for the current one. Only says yes or no, and only about the caller.
create function campus.has_password() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select u.encrypted_password <> '' from auth.users u where u.id = (select auth.uid())), false)
$$;
revoke execute on function campus.has_password() from public, anon, authenticated;
grant execute on function campus.has_password() to authenticated;
