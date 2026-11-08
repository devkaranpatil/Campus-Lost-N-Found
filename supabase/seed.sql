-- Local development only (runs on `supabase start` / `supabase db reset`,
-- never on the hosted project): the demo guard account guard@pict.edu / pict123.
do $$
declare
  guard_id uuid := '00000000-0000-4000-8000-00000000a001';
begin
  if exists (select 1 from auth.users where email = 'guard@pict.edu') then
    return;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', guard_id, 'authenticated', 'authenticated',
    'guard@pict.edu', extensions.crypt('pict123', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', '{"app": "campus", "name": "PICT Guard Desk"}',
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), guard_id, guard_id::text,
          jsonb_build_object('sub', guard_id::text, 'email', 'guard@pict.edu', 'email_verified', true),
          'email', now(), now(), now());

  -- The auth.users trigger created the campus profile; make it a guard.
  update campus.profiles set role = 'ADMIN' where id = guard_id;
end;
$$;
