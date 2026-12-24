-- The guard is told about the lock on the wrong code that causes it, not on the
-- next try. Otherwise the same as after 20261224106000.
create or replace function campus_private.check_release(item_tag bigint, pickup_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item campus.desk_items%rowtype;
  r campus.requests%rowtype;
  c campus.request_codes%rowtype;
  most int := campus_private.setting_int('max_wrong_codes', 5);
begin
  select * into r from campus.requests
    where state = 'APPROVED' and item_id = (select id from campus.desk_items where tag = item_tag) for update;
  if not found or r.collect_by < now() then
    return jsonb_build_object('ok', false, 'message', 'No approved collection for this item');
  end if;
  select * into item from campus.desk_items where id = r.item_id for update;
  if item.state <> 'RESERVED' then
    return jsonb_build_object('ok', false, 'message', 'No approved collection for this item');
  end if;
  select * into c from campus.request_codes where request_id = r.id for update;
  if c.locked_at is not null then
    return jsonb_build_object('ok', false, 'message', 'Locked after too many wrong codes. An admin must issue a new code');
  end if;
  if c.code is distinct from upper(btrim(coalesce(pickup_code, ''))) then
    update campus.request_codes set wrong_attempts = wrong_attempts + 1,
      locked_at = case when wrong_attempts + 1 >= most then now() end where request_id = r.id;
    perform campus_private.record_event('WRONG_CODE', 'ITEM', item.id);
    if c.wrong_attempts + 1 >= most then
      perform campus_private.record_event('CODE_LOCKED', 'ITEM', item.id);
      perform campus_private.notify_role('ADMIN', 'OVERSIGHT', 'Pickup locked',
        format('Item %s was locked after %s wrong codes.', item.tag, most), format('/admin/cases/%s', r.id));
      perform campus_private.notify_role('PRINCIPAL', 'OVERSIGHT', 'Pickup locked',
        format('Item %s was locked after %s wrong codes.', item.tag, most), '/principal');
      return jsonb_build_object('ok', false, 'message', 'Locked after too many wrong codes. An admin must issue a new code');
    end if;
    return jsonb_build_object('ok', false, 'message', 'That code doesn''t match this item');
  end if;
  return jsonb_build_object('ok', true, 'request_id', r.id, 'item_id', item.id, 'tag', item.tag, 'title', item.title,
    'category', item.category, 'student_name', r.student_name, 'roll_number', r.roll_number,
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', p.bucket, 'path', p.storage_path) order by p.position), '[]')
               from campus.desk_item_photos p where p.item_id = item.id));
end;
$$;
