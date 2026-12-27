-- Leaving can't clear a suspension, remove staff from the log's reach, or erase requests.
create or replace function campus_private.prepare_account_deletion(target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from campus.profiles where id = target_id and suspended_at is not null) then
    perform campus_private.fail('A suspended account can''t leave');
  end if;
  if exists (select 1 from campus.profiles where id = target_id and role <> 'STUDENT')
     or exists (select 1 from campus.audit_events where actor_id = prepare_account_deletion.target_id and actor_role in ('GUARD', 'ADMIN', 'PRINCIPAL')) then
    perform campus_private.fail('Staff accounts can''t leave, now or later, because the log refers to them');
  end if;
  if campus_private.has_live_request(target_id) then
    perform campus_private.fail('Collect your approved item or withdraw your open request first');
  end if;
  update campus.claims set status = 'WITHDRAWN', decided_at = now()
    where claimant_id = target_id and status = 'PENDING';
  -- Requests stay as the college's record; the account link is cleared.
  update campus.requests set state = 'WITHDRAWN', closed_at = now(), updated_at = now()
    where student_ref = target_id and state = 'NOT_AT_DESK';
end;
$$;
