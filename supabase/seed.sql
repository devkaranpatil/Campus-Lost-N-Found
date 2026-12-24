-- Local development only (runs on `supabase start` / `supabase db reset`,
-- never on the hosted project): one demo account per staff role, password pict123.
do $$
declare
  demo record;
begin
  for demo in
    select * from (values
      ('00000000-0000-4000-8000-00000000a001'::uuid, 'guard@pict.edu', 'PICT Guard Desk', 'GUARD'),
      ('00000000-0000-4000-8000-00000000a002'::uuid, 'admin@pict.edu', 'PICT Admin Office', 'ADMIN'),
      ('00000000-0000-4000-8000-00000000a003'::uuid, 'principal@pict.edu', 'PICT Principal', 'PRINCIPAL')
    ) as accounts(id, email, name, role)
  loop
    continue when exists (select 1 from auth.users where email = demo.email);

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', demo.id, 'authenticated', 'authenticated',
      demo.email, extensions.crypt('pict123', extensions.gen_salt('bf')), now(),
      '{"provider": "email", "providers": ["email"]}', jsonb_build_object('app', 'campus', 'name', demo.name),
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), demo.id, demo.id::text,
            jsonb_build_object('sub', demo.id::text, 'email', demo.email, 'email_verified', true),
            'email', now(), now(), now());

    -- The auth.users trigger created the campus profile as a student.
    update campus.profiles set role = demo.role where id = demo.id;
  end loop;
end;
$$;
