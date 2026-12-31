-- A student's saved roll and contact number, to fill in new requests.
-- Not columns on profiles: admins and the principal can read every profile,
-- and nobody but the student should read these. A request still stores its own copy.
create table campus.saved_contacts (
  user_id uuid primary key default auth.uid() references campus.profiles (id) on delete cascade,
  roll_number text check (char_length(btrim(roll_number)) between 1 and 40),
  contact_number text check (char_length(btrim(contact_number)) between 5 and 40)
);
alter table campus.saved_contacts enable row level security;
create policy "saved contacts: own only" on campus.saved_contacts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on campus.saved_contacts from anon, authenticated;
grant select, insert, update, delete on campus.saved_contacts to authenticated;

create or replace function campus.export_my_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select campus_private.export_old_data() || jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(campus.my_request((r ->> 'id')::uuid)), '[]') from jsonb_array_elements(campus.my_requests()) r),
    'receipts', campus.my_receipts(),
    'request_messages', (select coalesce(jsonb_agg(jsonb_build_object('body', m.body, 'created_at', m.created_at) order by m.id), '[]')
                         from campus.request_messages m where m.sender_id = (select auth.uid())),
    'saved_contact', (select jsonb_build_object('roll_number', c.roll_number, 'contact_number', c.contact_number)
                      from campus.saved_contacts c where c.user_id = (select auth.uid())))
$$;
