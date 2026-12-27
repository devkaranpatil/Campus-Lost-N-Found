-- =============================================================================
-- Four roles instead of two. The old ADMIN meant "guard", so it becomes GUARD;
-- ADMIN and PRINCIPAL are new levels above it.
-- =============================================================================
alter table campus.profiles drop constraint profiles_role_check;
update campus.profiles set role = case role when 'ADMIN' then 'GUARD' else 'STUDENT' end;
alter table campus.profiles
  alter column role set default 'STUDENT',
  add constraint profiles_role_check check (role in ('STUDENT', 'GUARD', 'ADMIN', 'PRINCIPAL'));

-- The caller's role; null when signed out, not a member, or suspended.
create function campus_private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from campus.profiles where id = (select auth.uid()) and suspended_at is null
$$;

create function campus_private.require_role(variadic allowed text[]) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(campus_private.my_role() = any (allowed), false) then
    return (select auth.uid());
  end if;
  raise exception 'Your account can''t do this' using errcode = '42501';
end;
$$;

-- The old guard tools keep working for guards only, until they are removed.
create or replace function campus_private.is_guard() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(campus_private.my_role() = 'GUARD', false)
$$;

create function campus_private.is_reviewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(campus_private.my_role() in ('ADMIN', 'PRINCIPAL'), false)
$$;

-- Every reason a member of staff gives goes through this.
create function campus_private.clean_reason(why text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if char_length(btrim(coalesce(why, ''))) not between 5 and 300 then
    raise exception 'Give a reason of 5 to 300 characters' using errcode = 'P0001';
  end if;
  return btrim(why);
end;
$$;

drop policy "profiles: read own, guards read all" on campus.profiles;
create policy "profiles: read own, reviewers read all" on campus.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select campus_private.is_reviewer()));

drop policy "profiles: join as a student" on campus.profiles;
create policy "profiles: join as a student" on campus.profiles
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and role = 'STUDENT'
    and suspended_at is null
    and email = ((select auth.jwt()) ->> 'email')
  );

-- Areas are looked after by admins now.
drop policy "areas: guards add" on campus.areas;
drop policy "areas: guards edit" on campus.areas;
create policy "areas: reviewers add" on campus.areas
  for insert to authenticated with check ((select campus_private.is_reviewer()));
create policy "areas: reviewers edit" on campus.areas
  for update to authenticated
  using ((select campus_private.is_reviewer())) with check ((select campus_private.is_reviewer()));

-- People lists: same bodies as before, reviewers instead of guards.
do $$
declare
  fn text;
begin
  foreach fn in array array['campus.list_users(text,text,boolean,int)', 'campus.user_history(uuid)'] loop
    execute replace(pg_get_functiondef(fn::regprocedure),
      'campus_private.require_guard()', 'campus_private.require_role(''ADMIN'', ''PRINCIPAL'')');
  end loop;
end;
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'campus_private.my_role()', 'campus_private.require_role(text[])', 'campus_private.is_reviewer()',
    'campus_private.clean_reason(text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end;
$$;
grant execute on function campus_private.my_role() to authenticated;
grant execute on function campus_private.is_reviewer() to authenticated;
