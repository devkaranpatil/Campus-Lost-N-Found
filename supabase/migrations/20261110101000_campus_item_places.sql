-- =============================================================================
-- A report's place: building + floor (+ optional area).
--
-- items.location stays, but as a label the database writes ("A2 building,
-- 1st floor, Library"). Reports saved before this change keep their old
-- location text until someone places them.
-- =============================================================================

alter table campus.items
  add column building_code text references campus.buildings (code),
  add column floor_level int,
  add column area_id uuid references campus.areas (id),
  -- Not checked when floor_level is null (outdoor places, old reports).
  add constraint items_floor_fkey foreign key (building_code, floor_level)
    references campus.floors (building_code, level);

create index items_place_idx on campus.items (building_code, floor_level);
create index items_area_idx on campus.items (area_id) where area_id is not null;

-- The old fixed list of 13 location names is gone.
do $$
declare
  old_check record;
begin
  for old_check in
    select conname from pg_constraint
    where conrelid = 'campus.items'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%campus_locations%'
  loop
    execute format('alter table campus.items drop constraint %I', old_check.conname);
  end loop;
end;
$$;
drop function campus_private.campus_locations();

create or replace function campus_private.place_label(b text, lvl int, area uuid) returns text
language sql stable security definer set search_path = '' as $$
  select concat_ws(', ',
    (select name from campus.buildings where code = b),
    (select label from campus.floors where building_code = b and level = lvl),
    (select name from campus.areas where id = area))
$$;
revoke execute on function campus_private.place_label(text, int, uuid) from public, anon, authenticated;

-- Reporter name, timestamps, place rules and the location label.
create or replace function campus_private.items_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  place_kind text;
  place_changed boolean;
begin
  -- campus_private.place_legacy_items() places old reports without applying
  -- the rules below or touching updated_at.
  if tg_op = 'UPDATE' and current_setting('campus.legacy_placement', true) = 'on' then
    new.location := campus_private.place_label(new.building_code, new.floor_level, new.area_id);
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.reporter_name := coalesce((select name from campus.profiles where id = new.reporter_id), '');
    new.last_active_at := now();
    if new.item_date > current_date + 1 then
      raise exception 'The date can''t be in the future' using errcode = 'check_violation';
    end if;
    place_changed := true;
  else
    place_changed := (new.building_code, new.floor_level, new.area_id)
      is distinct from (old.building_code, old.floor_level, old.area_id);
  end if;

  if place_changed then
    if new.building_code is null then
      raise exception 'Choose where on campus' using errcode = 'check_violation';
    end if;
    select kind into place_kind from campus.buildings where code = new.building_code;
    if place_kind is null then
      raise exception 'Unknown campus place' using errcode = 'check_violation';
    end if;
    if place_kind = 'building' and new.floor_level is null then
      raise exception 'Choose a floor' using errcode = 'check_violation';
    end if;
    if place_kind <> 'building' and (new.floor_level is not null or new.area_id is not null) then
      raise exception 'That place has no floors' using errcode = 'check_violation';
    end if;
    if new.floor_level is not null and not exists (
      select 1 from campus.floors where building_code = new.building_code and level = new.floor_level
    ) then
      raise exception 'That floor is not in this building' using errcode = 'check_violation';
    end if;
    -- A retired area is allowed only if the report already had it.
    if new.area_id is not null and not exists (
      select 1 from campus.areas a
      where a.id = new.area_id and a.building_code = new.building_code and a.level = new.floor_level
        and (a.active or (tg_op = 'UPDATE' and old.area_id = a.id))
    ) then
      raise exception 'That area is not on this floor' using errcode = 'check_violation';
    end if;
    new.location := campus_private.place_label(new.building_code, new.floor_level, new.area_id);
  end if;

  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function campus_private.items_before_write() from public, anon, authenticated;

-- Renaming an area refreshes the label on its reports.
create or replace function campus_private.areas_after_rename() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update campus.items
    set location = campus_private.place_label(building_code, floor_level, area_id)
    where area_id = new.id;
  return null;
end;
$$;
revoke execute on function campus_private.areas_after_rename() from public, anon, authenticated;
create trigger areas_after_rename after update of name on campus.areas
  for each row when (old.name is distinct from new.name)
  execute function campus_private.areas_after_rename();

-- Places reports saved under the old location names, but only where the old
-- name means exactly one place. Safe to run again: it skips placed reports.
create or replace function campus_private.place_legacy_items() returns int
language plpgsql security definer set search_path = '' as $$
declare
  placed int;
begin
  perform set_config('campus.legacy_placement', 'on', true);
  update campus.items i
    set building_code = known.code,
        floor_level = known.level,
        area_id = (select a.id from campus.areas a
                   where a.building_code = known.code and a.level = known.level and a.name = known.area)
  from (values
    ('Library', 'A2', 1, 'Library'),
    ('Auditorium', 'F', 0, 'Main auditorium'),
    ('Canteen', 'CANTEEN', null::int, null::text),
    ('Canteen Area', 'CANTEEN', null::int, null::text),
    ('Sports Ground', 'GROUND', null::int, null::text),
    ('Sports Field', 'GROUND', null::int, null::text)
  ) as known(old_location, code, level, area)
  where i.building_code is null and i.location = known.old_location;
  get diagnostics placed = row_count;
  perform set_config('campus.legacy_placement', 'off', true);
  return placed;
end;
$$;
revoke execute on function campus_private.place_legacy_items() from public, anon, authenticated;

select campus_private.place_legacy_items();

-- Clients write the place, never the label.
revoke insert (location), update (location) on campus.items from authenticated;
grant insert (building_code, floor_level, area_id) on campus.items to authenticated;
grant update (building_code, floor_level, area_id) on campus.items to authenticated;

notify pgrst, 'reload schema';
