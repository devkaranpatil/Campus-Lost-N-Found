-- =============================================================================
-- Campus Lost & Found: server-side rules as database functions.
--
-- Functions that change other people's rows are SECURITY DEFINER with
-- search_path = '' and check the caller first (auth.uid(), is_guard()).
-- EXECUTE is revoked from public by default and granted explicitly.
-- =============================================================================

-- Raise an error PostgREST returns as a 400 with this message.
create or replace function campus_private.fail(message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', message using errcode = 'P0001';
end;
$$;

create or replace function campus_private.require_member() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not campus_private.is_member() then
    raise exception 'Sign in with an active campus account first' using errcode = '42501';
  end if;
  return uid;
end;
$$;

create or replace function campus_private.require_guard() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not campus_private.is_guard() then
    raise exception 'Only campus guards can do this' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

-- No 0/O/1/I so codes read cleanly off a phone screen.
create or replace function campus_private.new_pickup_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from campus.claim_codes where pickup_code = code);
  end loop;
  return code;
end;
$$;

-- -----------------------------------------------------------------------------
-- Claims
-- -----------------------------------------------------------------------------

-- Accept a claim. Both steps are conditional, so two concurrent accepts on one
-- item can't both win.
create or replace function campus.accept_claim(claim_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  c campus.claims%rowtype;
  target campus.items%rowtype;
  other record;
begin
  select * into c from campus.claims where id = claim_id;
  if not found then perform campus_private.fail('Claim not found'); end if;
  select * into target from campus.items where id = c.item_id;
  if not found then perform campus_private.fail('This report no longer exists'); end if;
  if target.reporter_id <> uid and not campus_private.is_guard() then
    raise exception 'Only the reporter can accept claims on this item' using errcode = '42501';
  end if;
  if c.status <> 'PENDING' then perform campus_private.fail('Only pending claims can be accepted'); end if;

  update campus.items set status = 'CLAIMED' where id = target.id and status = 'OPEN';
  if not found then perform campus_private.fail('This item is no longer open for claims'); end if;

  update campus.claims set status = 'ACCEPTED', decided_by = uid, decided_at = now()
    where id = c.id and status = 'PENDING';
  if not found then
    update campus.items set status = 'OPEN' where id = target.id and status = 'CLAIMED';
    perform campus_private.fail('Only pending claims can be accepted');
  end if;

  insert into campus.claim_codes (claim_id, pickup_code) values (c.id, campus_private.new_pickup_code());

  perform campus_private.notify(c.claimant_id, 'CLAIM_ACCEPTED', 'Your claim was accepted',
    case when target.custody = 'AT_DESK'
      then format('Your claim on "%s" was accepted. Collect it from the guard desk with your pickup code.', target.title)
      else format('Your claim on "%s" was accepted. Arrange the handover and show your pickup code.', target.title) end,
    '/claims', target.id, c.id);

  for other in
    update campus.claims
      set status = 'REJECTED', decided_at = now(), decision_note = 'Item was claimed by another student.'
      where item_id = target.id and status = 'PENDING' and id <> c.id
      returning id, claimant_id
  loop
    perform campus_private.notify(other.claimant_id, 'CLAIM_REJECTED', 'Claim not accepted',
      format('"%s" was claimed by another student.', target.title), '/claims', target.id, other.id);
  end loop;

  perform campus_private.audit('CLAIM_ACCEPTED', 'CLAIM', c.id,
    format('Accepted %s''s claim on "%s"', c.student_name, target.title));
  return jsonb_build_object('claim_id', c.id, 'item_id', target.id, 'status', 'ACCEPTED');
end;
$$;

create or replace function campus.reject_claim(claim_id uuid, note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  c campus.claims%rowtype;
  target campus.items%rowtype;
  clean_note text := nullif(left(btrim(coalesce(note, '')), 300), '');
begin
  select * into c from campus.claims where id = claim_id;
  if not found then perform campus_private.fail('Claim not found'); end if;
  select * into target from campus.items where id = c.item_id;
  if not found then perform campus_private.fail('This report no longer exists'); end if;
  if target.reporter_id <> uid and not campus_private.is_guard() then
    raise exception 'Only the reporter can reject claims on this item' using errcode = '42501';
  end if;
  update campus.claims set status = 'REJECTED', decision_note = clean_note, decided_by = uid, decided_at = now()
    where id = c.id and status = 'PENDING';
  if not found then perform campus_private.fail('Only pending claims can be rejected'); end if;

  perform campus_private.notify(c.claimant_id, 'CLAIM_REJECTED', 'Claim not accepted',
    case when clean_note is null
      then format('Your claim on "%s" wasn''t accepted.', target.title)
      else format('Your claim on "%s" wasn''t accepted: %s', target.title, clean_note) end,
    '/claims', target.id, c.id);
  perform campus_private.audit('CLAIM_REJECTED', 'CLAIM', c.id,
    format('Rejected %s''s claim on "%s"', c.student_name, target.title));
  return jsonb_build_object('claim_id', c.id, 'status', 'REJECTED');
end;
$$;

create or replace function campus.withdraw_claim(claim_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  update campus.claims set status = 'WITHDRAWN', decided_at = now()
    where id = claim_id and claimant_id = uid and status = 'PENDING';
  if not found then perform campus_private.fail('Only your own pending claim can be withdrawn'); end if;
  return jsonb_build_object('claim_id', claim_id, 'status', 'WITHDRAWN');
end;
$$;

-- Completes a handover after checking the claimant's pickup code.
create or replace function campus_private.finish_handover(target_claim uuid, code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c campus.claims%rowtype;
  expected text;
  target campus.items%rowtype;
begin
  select * into c from campus.claims where id = target_claim;
  if not found or c.status <> 'ACCEPTED' or c.completed_at is not null then
    perform campus_private.fail('This claim is not waiting for a handover');
  end if;
  select pickup_code into expected from campus.claim_codes where claim_id = c.id;
  if expected is null or expected <> upper(btrim(coalesce(code, ''))) then
    perform campus_private.fail('That pickup code does not match');
  end if;
  update campus.items set status = 'RETURNED', returned_at = now()
    where id = c.item_id and status = 'CLAIMED'
    returning * into target;
  if not found then perform campus_private.fail('The item is not in a claimed state'); end if;
  update campus.claims set completed_at = now(), completed_by = (select auth.uid()) where id = c.id;

  perform campus_private.notify(c.claimant_id, 'ITEM_RETURNED', 'Item handed over',
    format('"%s" is marked as returned to you. Glad it found its way back!', target.title),
    '/claims', target.id, c.id);
  perform campus_private.audit('HANDOVER_COMPLETED', 'CLAIM', c.id,
    format('Handed "%s" to %s (pickup code checked)', target.title, c.student_name));
  return jsonb_build_object('item_id', target.id, 'title', target.title, 'status', 'RETURNED', 'student_name', c.student_name);
end;
$$;

-- Reporter (direct handover) or guard confirms with the claimant's code.
create or replace function campus.complete_handover(claim_id uuid, pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  target_item uuid;
begin
  select item_id into target_item from campus.claims where id = claim_id;
  if not campus_private.is_guard()
     and not exists (select 1 from campus.items where id = target_item and reporter_id = uid) then
    raise exception 'Only the reporter or a guard can complete a handover' using errcode = '42501';
  end if;
  return campus_private.finish_handover(complete_handover.claim_id, complete_handover.pickup_code);
end;
$$;

-- Guard desk: who does this code belong to?
create or replace function campus.lookup_pickup(pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  code text := upper(btrim(coalesce(lookup_pickup.pickup_code, '')));
  found_claim jsonb;
begin
  perform campus_private.require_guard();
  if code !~ '^[A-Z0-9]{6}$' then
    perform campus_private.fail('Pickup codes are 6 letters and numbers');
  end if;
  select jsonb_build_object(
      'claim_id', c.id,
      'student_name', c.student_name,
      'roll_number', c.roll_number,
      'contact_number', c.contact_number,
      'verification_answer', c.verification_answer,
      'claimant_email', p.email,
      'item', jsonb_build_object(
        'id', i.id, 'title', i.title, 'category', i.category, 'location', i.location,
        'custody', i.custody, 'verification_question', i.verification_question,
        'verification_secret', s.verification_secret
      )
    ) into found_claim
  from campus.claim_codes cc
  join campus.claims c on c.id = cc.claim_id
  join campus.items i on i.id = c.item_id
  left join campus.item_secrets s on s.item_id = i.id
  left join campus.profiles p on p.id = c.claimant_id
  where cc.pickup_code = code and c.status = 'ACCEPTED' and c.completed_at is null;
  if found_claim is null then perform campus_private.fail('No claim is waiting for that pickup code'); end if;
  return found_claim;
end;
$$;

create or replace function campus.complete_pickup(pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target_claim uuid;
begin
  perform campus_private.require_guard();
  select cc.claim_id into target_claim
  from campus.claim_codes cc join campus.claims cl on cl.id = cc.claim_id
  where cc.pickup_code = upper(btrim(coalesce(complete_pickup.pickup_code, ''))) and cl.status = 'ACCEPTED' and cl.completed_at is null;
  if target_claim is null then perform campus_private.fail('No claim is waiting for that pickup code'); end if;
  return campus_private.finish_handover(target_claim, complete_pickup.pickup_code);
end;
$$;

-- -----------------------------------------------------------------------------
-- Reports: status, renewal, desk custody, disposal, moderation
-- -----------------------------------------------------------------------------

-- Reopen (OPEN) or close by hand (RETURNED). CLAIMED only comes from accepting a claim.
create or replace function campus.set_item_status(item_id uuid, new_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
  target campus.items%rowtype;
begin
  select * into target from campus.items where id = item_id;
  if not found then perform campus_private.fail('Item not found'); end if;
  if target.reporter_id <> uid and not campus_private.is_guard() then
    raise exception 'You can only update your own reports' using errcode = '42501';
  end if;
  if new_status not in ('OPEN', 'RETURNED') then
    perform campus_private.fail('Status can only be set to OPEN or RETURNED here; CLAIMED happens by accepting a claim');
  end if;
  if new_status = 'OPEN' then
    update campus.items set status = 'OPEN', archived_at = null, returned_at = null, expiry_reminder_sent_at = null,
      disposal_outcome = null, disposal_note = null, disposed_at = null, last_active_at = now()
      where id = target.id;
  else
    update campus.items set status = 'RETURNED', returned_at = now() where id = target.id;
    update campus.claims set completed_at = now(), completed_by = uid
      where campus.claims.item_id = target.id and status = 'ACCEPTED' and completed_at is null;
  end if;
  perform campus_private.audit('ITEM_STATUS_CHANGED', 'ITEM', target.id,
    format('Changed "%s" from %s to %s', target.title, target.status, new_status));
  return jsonb_build_object('item_id', target.id, 'status', new_status);
end;
$$;

create or replace function campus.renew_item(item_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_member();
begin
  update campus.items set last_active_at = now(), expiry_reminder_sent_at = null
    where id = item_id and status = 'OPEN' and (reporter_id = uid or campus_private.is_guard());
  if not found then perform campus_private.fail('Only your own open reports can be kept open'); end if;
  return jsonb_build_object('item_id', item_id, 'last_active_at', now());
end;
$$;

create or replace function campus.mark_at_desk(item_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target campus.items%rowtype;
  accepted campus.claims%rowtype;
begin
  perform campus_private.require_guard();
  select * into target from campus.items where id = item_id;
  if not found then perform campus_private.fail('Item not found'); end if;
  if target.type <> 'FOUND' then perform campus_private.fail('Only found items can be held at the desk'); end if;
  if target.status not in ('OPEN', 'CLAIMED') then perform campus_private.fail('Only open or claimed items can be received at the desk'); end if;
  if target.custody = 'AT_DESK' then perform campus_private.fail('This item is already at the desk'); end if;

  update campus.items set custody = 'AT_DESK', desk_received_at = now() where id = target.id;
  perform campus_private.audit('ITEM_AT_DESK', 'ITEM', target.id, format('Received "%s" at the guard desk', target.title));

  select * into accepted from campus.claims
    where campus.claims.item_id = target.id and status = 'ACCEPTED' and completed_at is null;
  if found then
    perform campus_private.notify(accepted.claimant_id, 'ITEM_AT_DESK', 'Your item is at the guard desk',
      format('"%s" is waiting at the guard desk. Bring your pickup code and ID.', target.title),
      '/claims', target.id, accepted.id);
  end if;
  return jsonb_build_object('item_id', target.id, 'custody', 'AT_DESK', 'desk_received_at', now());
end;
$$;

create or replace function campus.dispose_item(item_id uuid, outcome text, note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target campus.items%rowtype;
  clean_note text := nullif(left(btrim(coalesce(note, '')), 300), '');
begin
  perform campus_private.require_guard();
  select * into target from campus.items where id = item_id;
  if not found then perform campus_private.fail('Item not found'); end if;
  if target.status <> 'ARCHIVED' then perform campus_private.fail('Only archived (unclaimed) items can be donated or disposed of'); end if;
  if outcome not in ('DONATED', 'DISPOSED') then perform campus_private.fail('Outcome must be DONATED or DISPOSED'); end if;
  update campus.items set disposal_outcome = outcome, disposal_note = clean_note, disposed_at = now() where id = target.id;
  perform campus_private.audit('ITEM_DISPOSED', 'ITEM', target.id,
    format('%s unclaimed "%s"%s', case outcome when 'DONATED' then 'Donated' else 'Disposed of' end, target.title,
      coalesce(' - ' || clean_note, '')));
  return jsonb_build_object('item_id', target.id, 'disposal_outcome', outcome);
end;
$$;

create or replace function campus.resolve_report(report_id uuid, action text, note text default null, delete_item boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_guard();
  report campus.moderation_reports%rowtype;
  clean_note text := nullif(left(btrim(coalesce(note, '')), 300), '');
  removed boolean := false;
begin
  select * into report from campus.moderation_reports where id = report_id;
  if not found then perform campus_private.fail('Report not found'); end if;
  if report.status <> 'PENDING' then perform campus_private.fail('This report has already been handled'); end if;
  if action not in ('RESOLVE', 'DISMISS') then perform campus_private.fail('Action must be RESOLVE or DISMISS'); end if;

  if action = 'RESOLVE' and delete_item and report.item_id is not null then
    delete from campus.items where id = report.item_id;  -- also resolves other pending flags
    removed := true;
  end if;
  update campus.moderation_reports
    set status = case action when 'RESOLVE' then 'RESOLVED' else 'DISMISSED' end,
        resolved_by = uid, resolved_at = now(), resolution_note = clean_note, item_deleted = removed
    where id = report.id;
  perform campus_private.audit(case action when 'RESOLVE' then 'REPORT_RESOLVED' else 'REPORT_DISMISSED' end,
    'MODERATION_REPORT', report.id,
    format('%s a %s report on "%s"%s%s', case action when 'RESOLVE' then 'Resolved' else 'Dismissed' end,
      lower(replace(report.reason, '_', ' ')), report.item_title,
      case when removed then ' and removed the post' else '' end, coalesce(' - ' || clean_note, '')));
  return jsonb_build_object('report_id', report.id, 'item_deleted', removed);
end;
$$;

-- -----------------------------------------------------------------------------
-- Conversations and alerts
-- -----------------------------------------------------------------------------
create or replace function campus.mark_thread_read(claim_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if campus_private.claim_party(claim_id) is null then return; end if;
  update campus.messages m set read_at = now()
    where m.claim_id = mark_thread_read.claim_id and m.sender_id <> (select auth.uid()) and m.read_at is null;
end;
$$;

create or replace function campus.mark_all_notifications_read() returns void
language sql security invoker set search_path = '' as $$
  update campus.notifications set read_at = now()
  where recipient_id = (select auth.uid()) and read_at is null
$$;

-- -----------------------------------------------------------------------------
-- Guards: people management (suspension also bans in Auth via the guard-users function)
-- -----------------------------------------------------------------------------
create or replace function campus.list_users(search text default null, role_filter text default null,
                                             suspended_only boolean default false, page int default 1)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  page_size constant int := 25;
  pattern text := '%' || replace(replace(coalesce(btrim(search), ''), '%', ''), '_', '') || '%';
  result jsonb;
  total int;
begin
  perform campus_private.require_guard();
  select count(*) into total from campus.profiles p
    where (p.name ilike pattern or p.email ilike pattern)
      and (role_filter is null or p.role = role_filter)
      and (not suspended_only or p.suspended_at is not null);
  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb) into result from (
    select p.created_at, jsonb_build_object(
      'id', p.id, 'name', p.name, 'email', p.email, 'role', p.role,
      'suspended_at', p.suspended_at, 'suspended_reason', p.suspended_reason, 'created_at', p.created_at,
      'reports', (select count(*) from campus.items i where i.reporter_id = p.id),
      'claims', (select count(*) from campus.claims c where c.claimant_id = p.id),
      'rejected_claims', (select count(*) from campus.claims c where c.claimant_id = p.id and c.status = 'REJECTED')
    ) as row_data
    from campus.profiles p
    where (p.name ilike pattern or p.email ilike pattern)
      and (role_filter is null or p.role = role_filter)
      and (not suspended_only or p.suspended_at is not null)
    order by p.created_at desc
    limit page_size offset (greatest(page, 1) - 1) * page_size
  ) rows;
  return jsonb_build_object('users', result, 'page', greatest(page, 1), 'total', total,
                            'total_pages', greatest(ceil(total::numeric / page_size)::int, 1));
end;
$$;

create or replace function campus.user_history(user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform campus_private.require_guard();
  return jsonb_build_object(
    'claims', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'item_title', c.item_title, 'item_exists', c.item_id is not null, 'status', c.status,
        'decision_note', c.decision_note, 'created_at', c.created_at) order by c.created_at desc)
      from campus.claims c where c.claimant_id = user_history.user_id), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'title', i.title, 'type', i.type, 'status', i.status, 'created_at', i.created_at) order by i.created_at desc)
      from campus.items i where i.reporter_id = user_history.user_id), '[]'::jsonb),
    'flags_filed', (select count(*) from campus.moderation_reports m where m.reported_by = user_history.user_id)
  );
end;
$$;

create or replace function campus.set_user_role(user_id uuid, new_role text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := campus_private.require_guard();
  target campus.profiles%rowtype;
begin
  if new_role not in ('USER', 'ADMIN') then perform campus_private.fail('Role must be USER or ADMIN'); end if;
  if user_id = uid then perform campus_private.fail('You can''t change your own role'); end if;
  select * into target from campus.profiles where id = user_id;
  if not found then perform campus_private.fail('User not found'); end if;
  if new_role = 'ADMIN' and target.suspended_at is not null then
    perform campus_private.fail('Reinstate this account before making it a guard');
  end if;
  update campus.profiles set role = new_role where id = target.id;
  if target.role <> new_role then
    perform campus_private.audit('USER_ROLE_CHANGED', 'USER', target.id,
      format('Changed %s (%s) from %s to %s', target.name, target.email,
        case target.role when 'ADMIN' then 'guard' else 'student' end,
        case new_role when 'ADMIN' then 'guard' else 'student' end));
  end if;
  return jsonb_build_object('id', target.id, 'role', new_role);
end;
$$;

-- Called by the guard-users Edge Function (service role) after it checked the caller.
create or replace function campus_private.set_suspension(target_id uuid, actor_id uuid, suspend boolean, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target campus.profiles%rowtype;
  actor campus.profiles%rowtype;
  clean_reason text := nullif(left(btrim(coalesce(reason, '')), 300), '');
begin
  select * into actor from campus.profiles where id = actor_id and role = 'ADMIN' and suspended_at is null;
  if not found then raise exception 'Only campus guards can do this' using errcode = '42501'; end if;
  select * into target from campus.profiles where id = target_id;
  if not found then perform campus_private.fail('User not found'); end if;
  if target.role = 'ADMIN' then perform campus_private.fail('Guards cannot be suspended - change their role first'); end if;

  if suspend then
    update campus.profiles set suspended_at = now(), suspended_reason = clean_reason where id = target.id;
    update campus.claims set status = 'WITHDRAWN', decided_at = now(), decision_note = 'Account suspended.'
      where claimant_id = target.id and status = 'PENDING';
  else
    update campus.profiles set suspended_at = null, suspended_reason = null where id = target.id;
  end if;
  insert into campus.audit_log (actor_id, actor_name, actor_role, action, target_type, target_id, summary)
  values (actor.id, actor.name, actor.role, case when suspend then 'USER_SUSPENDED' else 'USER_REINSTATED' end, 'USER', target.id,
    left(format('%s %s (%s)%s', case when suspend then 'Suspended' else 'Reinstated' end, target.name, target.email,
      coalesce(' - ' || clean_reason, '')), 300));
  return jsonb_build_object('id', target.id, 'suspended', suspend);
end;
$$;

-- -----------------------------------------------------------------------------
-- Accounts: data export, preparing deletion
-- -----------------------------------------------------------------------------
create or replace function campus.export_my_data() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select to_jsonb(p) from campus.profiles p where p.id = (select auth.uid())),
    'reports', coalesce((select jsonb_agg(to_jsonb(i) - 'search') from campus.items i where i.reporter_id = (select auth.uid())), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c)) from campus.claims c where c.claimant_id = (select auth.uid())), '[]'),
    'messages_sent', coalesce((select jsonb_agg(to_jsonb(m)) from campus.messages m where m.sender_id = (select auth.uid())), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n)) from campus.notifications n where n.recipient_id = (select auth.uid())), '[]')
  )
$$;

-- Called by the delete-account Edge Function just before the auth user is
-- deleted (which cascades to the profile, the user's reports and claims).
create or replace function campus_private.prepare_account_deletion(target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from campus.profiles where id = target_id and role = 'ADMIN')
     and (select count(*) from campus.profiles where role = 'ADMIN') <= 1 then
    perform campus_private.fail('You are the only guard account - promote someone else first');
  end if;
  update campus.claims set status = 'WITHDRAWN', decided_at = now()
    where claimant_id = target_id and status = 'PENDING';
end;
$$;

-- -----------------------------------------------------------------------------
-- Map, insights
-- -----------------------------------------------------------------------------
create or replace function campus.map_summary(report_type text default null, status_filter text default 'OPEN', days int default null)
returns table (location text, total bigint, lost bigint, found bigint)
language sql stable security invoker set search_path = '' as $$
  select i.location,
         count(*) as total,
         count(*) filter (where i.type = 'LOST') as lost,
         count(*) filter (where i.type = 'FOUND') as found
  from campus.items i
  where (report_type is null or i.type = report_type)
    and (status_filter = 'ALL' or i.status = status_filter)
    and (days is null or days <= 0 or i.created_at >= now() - make_interval(days => least(days, 3650)))
  group by i.location
  order by total desc
$$;

create or replace function campus.guard_analytics(weeks int default 8) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  span int := greatest(weeks, 1);
  first_week date := date_trunc('week', now() - make_interval(weeks => span - 1))::date;
begin
  perform campus_private.require_guard();
  return jsonb_build_object(
    'total', (select count(*) from campus.items),
    'returned', (select count(*) from campus.items where status = 'RETURNED'),
    'return_rate', (select coalesce(round(100.0 * count(*) filter (where status = 'RETURNED') / nullif(count(*), 0)), 0) from campus.items),
    'median_days_to_return', (select round((percentile_cont(0.5) within group (order by extract(epoch from returned_at - created_at) / 86400))::numeric, 1)
                              from campus.items where returned_at is not null),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from campus.items group by status) s), '{}'),
    'hot_spots', coalesce((select jsonb_agg(jsonb_build_object('label', location, 'count', n) order by n desc)
                           from (select location, count(*) n from campus.items group by location order by n desc limit 6) l), '[]'),
    'top_categories', coalesce((select jsonb_agg(jsonb_build_object('label', category, 'count', n) order by n desc)
                                from (select category, count(*) n from campus.items group by category order by n desc limit 6) c), '[]'),
    'weekly', (select jsonb_agg(jsonb_build_object(
                 'week_start', w.week_start,
                 'lost', (select count(*) from campus.items i where i.type = 'LOST' and i.created_at >= w.week_start and i.created_at < w.week_start + 7),
                 'found', (select count(*) from campus.items i where i.type = 'FOUND' and i.created_at >= w.week_start and i.created_at < w.week_start + 7),
                 'returned', (select count(*) from campus.items i where i.returned_at >= w.week_start and i.returned_at < w.week_start + 7)
               ) order by w.week_start)
               from (select (first_week + 7 * g)::date as week_start from generate_series(0, span - 1) g) w),
    'pending_flags', (select count(*) from campus.moderation_reports where status = 'PENDING')
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Semantic matching (gte-small embeddings from the embed-item / assistant functions)
-- -----------------------------------------------------------------------------

-- Stores an item's embedding (service role only, from the embed-item function).
create or replace function campus_private.set_item_embedding(target_id uuid, vec extensions.vector(384)) returns void
language sql security definer set search_path = '' as $$
  insert into campus_private.item_embeddings (item_id, embedding, updated_at)
  values (target_id, vec, now())
  on conflict (item_id) do update set embedding = excluded.embedding, updated_at = now()
$$;

-- Open reports that mean roughly the same thing as a query vector. Used by the
-- chat assistant: anyone may search open reports.
create or replace function campus.match_items(query_embedding extensions.vector(384), want_type text default null,
                                              want_category text default null, min_similarity float default 0.78,
                                              max_results int default 5)
returns table (id uuid, similarity float)
language sql stable security definer set search_path = '' as $$
  select i.id, 1 - (e.embedding operator(extensions.<=>) query_embedding) as similarity
  from campus_private.item_embeddings e
  join campus.items i on i.id = e.item_id
  where i.status = 'OPEN'
    and (want_type is null or i.type = want_type)
    and (want_category is null or i.category = want_category)
    and 1 - (e.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by e.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(max_results, 1), 20)
$$;

-- After a report's embedding is stored: alert lost-report owners about
-- matching found reports, in both directions. Same category, then meaning
-- similarity plus small boosts for same place and nearby dates.
create or replace function campus_private.create_match_alerts(target_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me campus.items%rowtype;
  my_vec extensions.vector(384);
  threshold float := coalesce((select (value #>> '{}')::float from campus_private.settings where key = 'match_threshold'), 0.83);
  candidate record;
  strength float;
  lost_id uuid; lost_title text; lost_owner uuid;
  found_id uuid; found_title text;
  created int := 0;
begin
  select * into me from campus.items where id = target_id;
  select embedding into my_vec from campus_private.item_embeddings where item_id = target_id;
  if me.id is null or my_vec is null or me.status <> 'OPEN' then return 0; end if;

  for candidate in
    select i.id, i.title, i.reporter_id, i.location, i.item_date,
           1 - (e.embedding operator(extensions.<=>) my_vec) as similarity
    from campus_private.item_embeddings e
    join campus.items i on i.id = e.item_id
    where i.status = 'OPEN' and i.type <> me.type and i.category = me.category and i.reporter_id <> me.reporter_id
    order by e.embedding operator(extensions.<=>) my_vec
    limit 50
  loop
    strength := candidate.similarity
      + case when candidate.location = me.location then 0.03 else 0 end
      + case when abs(candidate.item_date - me.item_date) <= 14 then 0.02 else 0 end;
    continue when strength < threshold;

    if me.type = 'LOST' then
      lost_id := me.id; lost_title := me.title; lost_owner := me.reporter_id;
      found_id := candidate.id; found_title := candidate.title;
    else
      lost_id := candidate.id; lost_title := candidate.title; lost_owner := candidate.reporter_id;
      found_id := me.id; found_title := me.title;
    end if;
    if campus_private.notify(lost_owner, 'MATCH_FOUND', 'Possible match found',
         format('A found report for "%s" may match your lost item "%s".', found_title, lost_title),
         format('/items/%s', found_id), found_id, null, lost_id) is not null then
      created := created + 1;
    end if;
  end loop;
  return created;
end;
$$;

-- -----------------------------------------------------------------------------
-- Expiry: remind, then archive open reports with no activity (runs hourly)
-- -----------------------------------------------------------------------------
create or replace function campus_private.run_expiry_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ttl int := campus_private.setting_int('report_ttl_days', 60);
  reminder int := least(campus_private.setting_int('report_reminder_days', 7), ttl - 1);
  target record;
  archived int := 0;
  reminded int := 0;
begin
  for target in
    update campus.items i set status = 'ARCHIVED', archived_at = now()
    where i.status = 'OPEN' and i.last_active_at < now() - make_interval(days => ttl)
      and not exists (select 1 from campus.claims c where c.item_id = i.id and c.status = 'PENDING')
    returning i.id, i.title, i.reporter_id
  loop
    archived := archived + 1;
    perform campus_private.notify(target.reporter_id, 'REPORT_ARCHIVED', 'Report archived',
      format('"%s" had no activity for %s days and was archived. You can reopen it from the manage page.', target.title, ttl),
      format('/items/%s/manage', target.id), target.id);
  end loop;

  for target in
    update campus.items i set expiry_reminder_sent_at = now()
    where i.status = 'OPEN' and i.expiry_reminder_sent_at is null
      and i.last_active_at < now() - make_interval(days => ttl - reminder)
    returning i.id, i.title, i.reporter_id
  loop
    reminded := reminded + 1;
    perform campus_private.notify(target.reporter_id, 'REPORT_EXPIRING', 'Report expiring soon',
      format('"%s" will be archived in about %s days. Keep it open if you''re still looking.', target.title, reminder),
      format('/items/%s/manage', target.id), target.id);
  end loop;
  return jsonb_build_object('archived', archived, 'reminded', reminded);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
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
grant execute on function campus.export_my_data() to authenticated;
grant execute on function campus.map_summary(text, text, int) to anon, authenticated;
grant execute on function campus.guard_analytics(int) to authenticated;
grant execute on function campus.match_items(extensions.vector, text, text, float, int) to anon, authenticated, service_role;

-- Internal helpers the definer functions above call as their owner need no
-- grants; these are for the Edge Functions, which run as service_role.
grant execute on function campus_private.set_item_embedding(uuid, extensions.vector) to service_role;
grant execute on function campus_private.create_match_alerts(uuid) to service_role;
grant execute on function campus_private.set_suspension(uuid, uuid, boolean, text) to service_role;
grant execute on function campus_private.prepare_account_deletion(uuid) to service_role;
grant execute on function campus_private.run_expiry_sweep() to service_role;
grant select, insert, update, delete on all tables in schema campus to service_role;
grant usage, select on all sequences in schema campus to service_role;

-- -----------------------------------------------------------------------------
-- Hourly expiry job (pg_cron)
-- -----------------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('campus-expiry-sweep', '0 * * * *', $$select campus_private.run_expiry_sweep()$$);

-- -----------------------------------------------------------------------------
-- Auth is shared with another app in this project, so campus actions never
-- touch auth.users: suspension is enforced by campus RLS (is_member/is_guard),
-- and leaving deletes only the campus profile and everything hanging off it.
-- -----------------------------------------------------------------------------
create or replace function campus.set_user_suspension(user_id uuid, suspend boolean, reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return campus_private.set_suspension(user_id, campus_private.require_guard(), suspend, reason);
end;
$$;

create or replace function campus.leave_campus() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  perform campus_private.prepare_account_deletion(uid);
  -- Reports first, while the profile still exists (deleting a report writes
  -- an audit entry naming who did it).
  delete from campus.items where reporter_id = uid;
  -- Cascades to claims, messages, alerts and push subscriptions.
  delete from campus.profiles where id = uid;
end;
$$;

grant execute on function campus.set_user_suspension(uuid, boolean, text) to authenticated;
grant execute on function campus.leave_campus() to authenticated;

-- -----------------------------------------------------------------------------
-- Entry point for the embed-item Edge Function. Exposed through the Data API,
-- but EXECUTE is granted to service_role only (default privileges revoke it
-- from everyone else), so browsers can't call it.
-- -----------------------------------------------------------------------------
create or replace function campus.service_store_embedding(target_id uuid, vec extensions.vector(384)) returns int
language plpgsql security definer set search_path = '' as $$
begin
  perform campus_private.set_item_embedding(target_id, vec);
  return campus_private.create_match_alerts(target_id);
end;
$$;

revoke execute on function campus.service_store_embedding(uuid, extensions.vector) from public, anon, authenticated;
grant execute on function campus.service_store_embedding(uuid, extensions.vector) to service_role;
