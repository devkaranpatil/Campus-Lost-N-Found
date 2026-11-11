-- =============================================================================
-- Campus places: the buildings, floors and named areas of the PICT campus.
--
-- Source: the owner's labels on a satellite image (see
-- docs/superpowers/specs/2026-11-10-campus-3d-model-design.md).
-- Levels are integers: -1 basement, 0 ground, 1 first, and so on.
-- =============================================================================

create table campus.buildings (
  code text primary key check (code ~ '^[A-Z0-9]{1,12}$'),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  -- building: has floors. outdoor: one flat place. unplaced: a valid answer that is not on the model.
  kind text not null check (kind in ('building', 'outdoor', 'unplaced')),
  sort int not null default 0
);

create table campus.floors (
  building_code text not null references campus.buildings (code) on delete cascade,
  level int not null check (level between -2 and 20),
  label text not null,
  departments text not null default '',
  primary key (building_code, level)
);

create table campus.areas (
  id uuid primary key default gen_random_uuid(),
  building_code text not null,
  level int not null,
  name text not null check (char_length(name) between 2 and 60),
  -- Retired areas stay on old reports but cannot be chosen for new ones.
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (building_code, level) references campus.floors (building_code, level) on delete cascade
);
create unique index areas_name_idx on campus.areas (building_code, level, lower(name));

-- Names are stored trimmed, with single spaces.
create or replace function campus_private.areas_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  return new;
end;
$$;
revoke execute on function campus_private.areas_before_write() from public, anon, authenticated;
create trigger areas_before_write before insert or update on campus.areas
  for each row execute function campus_private.areas_before_write();

create or replace function campus_private.floor_label(level int) returns text
language sql immutable set search_path = '' as $$
  select case
    when level < 0 then 'Basement'
    when level = 0 then 'Ground floor'
    when level = 1 then '1st floor'
    when level = 2 then '2nd floor'
    when level = 3 then '3rd floor'
    else level || 'th floor'
  end
$$;
revoke execute on function campus_private.floor_label(int) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Seed data
-- -----------------------------------------------------------------------------
insert into campus.buildings (code, name, kind, sort) values
  ('A1', 'A1 building', 'building', 10),
  ('A2', 'A2 building', 'building', 20),
  ('A3', 'A3 building', 'building', 30),
  ('F', 'F building', 'building', 40),
  ('CANTEEN', 'Canteen building', 'building', 50),
  ('GH', 'Girls'' hostel', 'building', 60),
  ('BH', 'Boys'' hostel', 'building', 70),
  ('FABLAB', 'Fab Lab', 'building', 80),
  ('EDC', 'Sports dept / EDC', 'building', 90),
  ('BASKETBALL', 'Basketball court', 'outdoor', 100),
  ('GROUND', 'Volleyball / cricket ground', 'outdoor', 110),
  ('LAWN', 'Lawn', 'outdoor', 120),
  ('GATE', 'Main gate', 'outdoor', 130),
  ('OTHER', 'Not sure / somewhere else', 'unplaced', 900);

insert into campus.floors (building_code, level, label)
select span.code, g.level, campus_private.floor_label(g.level)
from (values
  ('A1', 0, 5), ('A2', 0, 3), ('A3', 0, 5), ('F', -1, 5), ('CANTEEN', 0, 5),
  ('GH', 0, 5), ('BH', 0, 5), ('FABLAB', 0, 0), ('EDC', 0, 0)
) as span(code, lowest, highest)
cross join lateral generate_series(span.lowest, span.highest) as g(level);

update campus.floors f set departments = known.departments
from (values
  ('A1', 0, 'E&TC'), ('A1', 1, 'Admin office, T&P office'), ('A1', 2, 'Computer Engineering'), ('A1', 3, 'IT'),
  ('A2', 0, 'E&TC'), ('A2', 1, 'Library, Reading hall'), ('A2', 2, 'Computer Engineering'), ('A2', 3, 'IT'),
  ('A3', 0, 'E&TC'), ('A3', 2, 'Computer Engineering'), ('A3', 3, 'IT'), ('A3', 4, 'IT'), ('A3', 5, 'AI&DS, ECE'),
  ('F', -1, 'Gym, Table tennis'), ('F', 0, 'Main auditorium'),
  ('CANTEEN', 0, 'Canteen'), ('CANTEEN', 1, 'Canteen'),
  ('FABLAB', 0, 'Fab Lab'), ('EDC', 0, 'Sports department, EDC, Robotics club')
) as known(code, level, departments)
where f.building_code = known.code and f.level = known.level;

update campus.floors set departments = 'First-year classes' where building_code = 'F' and level between 1 and 5;
update campus.floors set departments = 'Rooms' where building_code in ('GH', 'BH');

-- Every floor has these; guards add the rest in the app.
insert into campus.areas (building_code, level, name)
select f.building_code, f.level, common.name
from campus.floors f
cross join (values ('Corridor'), ('Staircase'), ('Washroom')) as common(name);

insert into campus.areas (building_code, level, name) values
  ('A2', 1, 'Library'), ('A2', 1, 'Reading hall'),
  ('A1', 1, 'Admin office'), ('A1', 1, 'T&P office'),
  ('F', 0, 'Main auditorium'), ('F', -1, 'Gym'), ('F', -1, 'Table tennis'),
  ('CANTEEN', 0, 'Canteen'), ('CANTEEN', 1, 'Canteen'),
  ('EDC', 0, 'Sports department'), ('EDC', 0, 'EDC'), ('EDC', 0, 'Robotics club workshop'),
  ('FABLAB', 0, 'Fab Lab');

-- -----------------------------------------------------------------------------
-- Access: everyone reads; guards add and edit areas; nobody deletes.
-- -----------------------------------------------------------------------------
alter table campus.buildings enable row level security;
alter table campus.floors enable row level security;
alter table campus.areas enable row level security;

create policy "buildings: anyone can read" on campus.buildings for select to anon, authenticated using (true);
create policy "floors: anyone can read" on campus.floors for select to anon, authenticated using (true);
create policy "areas: anyone can read" on campus.areas for select to anon, authenticated using (true);
create policy "areas: guards add" on campus.areas
  for insert to authenticated with check ((select campus_private.is_guard()));
create policy "areas: guards edit" on campus.areas
  for update to authenticated
  using ((select campus_private.is_guard())) with check ((select campus_private.is_guard()));

grant select on campus.buildings, campus.floors, campus.areas to anon, authenticated, service_role;
grant insert (building_code, level, name) on campus.areas to authenticated;
grant update (name, active) on campus.areas to authenticated;

notify pgrst, 'reload schema';
