# PICT 3D Campus Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Leaflet/OpenStreetMap heat map with a rotatable 3D model of the PICT campus where buildings and floors are coloured by report count and anyone can drill down building → floor → area → items, with a guard view over all reports.

**Architecture:** Campus structure (buildings, floors, areas) moves into three database tables, and a report stores `building_code`, `floor_level` and an optional `area_id`; `items.location` becomes a label the database writes. One `CampusExplorer` React component (a lazy-loaded three.js scene, an accessible list and a report panel) is used on Browse and in guard Insights. Pure modules hold the heat maths, selection logic and geometry so they can be unit-tested without a browser.

**Tech Stack:** Supabase (Postgres, RLS, Edge Functions on Deno), React 19 + TypeScript + Vite 8, Tailwind 4, three.js via React Three Fiber and drei, Vitest (new), node:test via tsx, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-10-campus-3d-model-design.md`. Read it before starting any task.

## Global Constraints

- Work on branch `feature/campus-3d-model`, created from `master` in Task 1.
- Commit messages carry no `Co-Authored-By` line and no "Generated with" line.
- Local only. Never run `supabase db push`, `supabase functions deploy`, or any tool that changes the hosted Supabase project. The owner deploys.
- Existing reports are real data. No migration may delete a report or overwrite the `location` text of a report it cannot place.
- Floor levels are integers: -1 basement, 0 ground, 1 first, and so on.
- Building codes, exactly: `A1`, `A2`, `A3`, `F`, `CANTEEN`, `GH`, `BH`, `FABLAB`, `EDC`, `BASKETBALL`, `GROUND`, `LAWN`, `GATE`, `OTHER`.
- `items.location` is written only by the database. No client code sends it.
- Package versions: `three@^0.187.0`, `@react-three/fiber@^9.8.2`, `@react-three/drei@^10.7.9`, `@types/three@^0.187.0`, `vitest@^5.1.0`.
- `frontend/tsconfig.app.json` sets `erasableSyntaxOnly` and `verbatimModuleSyntax`: no enums, no constructor parameter properties, and type-only imports use `import type`.
- Styling uses the existing Tailwind utility classes. The `slate-*`, `bg-white` and border classes are remapped for dark mode in `frontend/src/index.css`, so use those rather than new colours.
- The local Supabase stack must be running (`npm run db:start` at the repo root) for database and browser tests.
- Test commands: `npm run test:db` and `npm run test:unit` at the repo root; `npm test`, `npm run lint` and `npm run build` in `frontend/`; `npm test` in `e2e/`.
- The browser suite is expected to be red between Task 2 and Task 9, because the old report form writes `location`. Each task says which browser tests should pass.

## Review Focus

1. **An old report with no building is edited, claimed or closed.** It must keep working and keep its old location text. Pinned by the legacy test in Task 2 and the `placeForSave` test in Task 5.
2. **An area is retired after reports already use it.** Those reports keep their label and stay editable; nobody can newly choose the area; the picker still shows it for that one report. Pinned in Task 2 and by the `areaOptions` test in Task 5.
3. **No reports match (empty campus or a filter that matches nothing).** Colours fall back to neutral with no NaN or divide-by-zero, and the panel shows an empty state. Pinned by the heat tests in Task 5.
4. **WebGL is unavailable or the 3D chunk fails to load.** The list and report panel still work and a notice explains why there is no model. Pinned by the no-WebGL browser test in Task 8.
5. **The chat helper is told a floor the building does not have, or receives a tampered draft from the browser.** The bad value is dropped and the helper asks again. Pinned by the parser tests in Task 4.

---

## File Map

| File | Status | Responsibility |
|---|---|---|
| `supabase/migrations/20261110100000_campus_places.sql` | new | Buildings, floors, areas: tables, seed data, RLS |
| `supabase/migrations/20261110101000_campus_item_places.sql` | new | Place columns on items, write rules, label, legacy placement |
| `supabase/migrations/20261110102000_campus_heat.sql` | new | `campus_heat`, hot spots by building, match bonus by building |
| `supabase/tests/campus.test.ts` | modify | Database tests |
| `supabase/functions/_shared/assistantParser.ts` | modify | Phrase → place parsing, draft cleaning |
| `supabase/functions/_shared/assistantParser.test.ts` | new | Parser unit tests |
| `supabase/functions/assistant/index.ts` | modify | Use the new parser API |
| `frontend/src/types/campus.ts` | new | Campus types shared by the frontend |
| `frontend/src/campus/heat.ts` (+ test) | new | Roll-up of heat rows, colour scale |
| `frontend/src/campus/selection.ts` (+ test) | new | Selection → filters, titles, form helpers |
| `frontend/src/campus/geometry.ts` (+ test) | new | Building footprints in metres |
| `frontend/src/campus/structure.ts` (+ test) | new | Database rows → `Building[]` |
| `frontend/src/api/campus.ts` | new | Structure, heat and area requests |
| `frontend/src/hooks/useCampusStructure.ts` | new | Loads the structure for components |
| `frontend/src/components/campus/CampusList.tsx` | new | Accessible list of places with counts |
| `frontend/src/components/campus/PlacePanel.tsx` | new | Reports at the selected place |
| `frontend/src/components/campus/HeatLegend.tsx` | new | Colour legend |
| `frontend/src/components/campus/CampusExplorer.tsx` | new | Loads heat, holds selection, lays out scene/list/panel |
| `frontend/src/components/campus/CampusScene.tsx` | new | The three.js scene |
| `frontend/src/components/campus/LocationPicker.tsx` | new | Building / floor / area form fields |
| `frontend/src/components/guard/AreaEditor.tsx` | new | Guards add, rename, retire areas |
| `frontend/src/components/items/ItemForm.tsx`, `pages/Browse.tsx`, `pages/ReportItem.tsx`, `pages/GuardDashboard.tsx`, `components/guard/Insights.tsx`, `api/items.ts`, `api/supabase.ts`, `api/assistant.ts`, `types/item.ts` | modify | Switch to places |
| `frontend/src/components/map/CampusHeatMap.tsx`, `frontend/src/map/*`, `frontend/src/types/map.ts` | delete | Leaflet map |
| `e2e/tests/map-assistant.spec.ts`, `handover.spec.ts`, `navigation.spec.ts` | modify | Browser tests |
| `e2e/tests/campus-no-webgl.spec.ts` | new | Browser test with WebGL switched off |
| `package.json`, `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.app.json`, `.github/workflows/ci.yml`, `README.md`, `DEPLOY.md` | modify | Tooling and docs |

---

### Task 1: Campus places in the database

**Files:**
- Create: `supabase/migrations/20261110100000_campus_places.sql`
- Modify: `supabase/tests/campus.test.ts` (the `after` hook near line 94, and a new section before the `// --- map, insights, expiry` comment near line 311)

**Interfaces:**
- Consumes: `campus_private.is_guard()` (existing).
- Produces: tables `campus.buildings (code, name, kind, sort)`, `campus.floors (building_code, level, label, departments)`, `campus.areas (id, building_code, level, name, active, created_at)`; function `campus_private.floor_label(level int) returns text`.

- [ ] **Step 1: Create the branch and commit the spec and plan**

```bash
git checkout -b feature/campus-3d-model
git add docs/superpowers
git commit -m "Add the 3D campus model spec and implementation plan"
```

- [ ] **Step 2: Write the failing tests**

In `supabase/tests/campus.test.ts`, add this section immediately before the line `// --- map, insights, expiry ------------------------------------------------------------`:

```ts
// --- campus places -----------------------------------------------------------------

test('the campus structure is public and matches PICT', async () => {
  const { data: buildings, error } = await anon.from('buildings').select('code, name, kind').order('sort');
  assert.ifError(error);
  assert.deepEqual(
    buildings!.map((building) => building.code),
    ['A1', 'A2', 'A3', 'F', 'CANTEEN', 'GH', 'BH', 'FABLAB', 'EDC', 'BASKETBALL', 'GROUND', 'LAWN', 'GATE', 'OTHER']
  );
  assert.equal(buildings!.find((building) => building.code === 'LAWN')!.kind, 'outdoor');
  assert.equal(buildings!.find((building) => building.code === 'OTHER')!.kind, 'unplaced');

  const { data: floors } = await anon.from('floors').select('building_code, level, label, departments').order('level');
  const levels = (code: string) => floors!.filter((floor) => floor.building_code === code).map((floor) => floor.level);
  assert.deepEqual(levels('A1'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('A2'), [0, 1, 2, 3]);
  assert.deepEqual(levels('A3'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('F'), [-1, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('CANTEEN'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(levels('FABLAB'), [0]);
  assert.deepEqual(levels('LAWN'), []);
  const floor = (code: string, level: number) => floors!.find((row) => row.building_code === code && row.level === level)!;
  assert.equal(floor('F', -1).label, 'Basement');
  assert.equal(floor('F', 0).label, 'Ground floor');
  assert.equal(floor('A3', 4).label, '4th floor');
  assert.equal(floor('A3', 5).departments, 'AI&DS, ECE');
  assert.equal(floor('A3', 1).departments, '');
  assert.equal(floor('CANTEEN', 1).departments, 'Canteen');

  const { data: areas } = await anon.from('areas').select('name').eq('building_code', 'A2').eq('level', 1).order('name');
  assert.deepEqual(areas!.map((area) => area.name), ['Corridor', 'Library', 'Reading hall', 'Staircase', 'Washroom']);
});

test('guards manage areas; members cannot; names are unique per floor', async () => {
  const name = `Lab ${run}`;
  assert.ok((await finder.client.from('areas').insert({ building_code: 'A3', level: 2, name })).error, 'members cannot add areas');

  const added = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: `  ${name}  ` }).select().single();
  assert.ifError(added.error);
  assert.equal(added.data.name, name, 'names are trimmed');

  const duplicate = await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: name.toUpperCase() });
  assert.equal(duplicate.error?.code, '23505', 'same name in different case is a duplicate');
  assert.ok((await guard.client.from('areas').insert({ building_code: 'A2', level: 9, name })).error, 'the floor must exist');
  assert.ok((await guard.client.from('areas').insert({ building_code: 'A3', level: 2, name: 'x' })).error, 'names need 2+ characters');

  // A member's update matches no rows under RLS, so the area is unchanged.
  await finder.client.from('areas').update({ active: false }).eq('id', added.data.id);
  assert.equal((await anon.from('areas').select('active').eq('id', added.data.id).single()).data!.active, true);

  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', added.data.id)).error);
  assert.ok((await guard.client.from('areas').delete().eq('id', added.data.id)).error, 'areas are retired, never deleted');
});
```

In the `after` hook, add one line after the user-deletion loop so test areas are cleaned up (reports that used them are already gone, because deleting a user deletes their reports):

```ts
after(async () => {
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  await sql`delete from campus.areas where name like ${`%${run}%`}`;
  await sql`update campus_private.settings set value = '[]' where key = 'allowed_email_domains'`;
  await sql.end();
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx tsx --test --test-name-pattern="campus structure|guards manage areas" supabase/tests/campus.test.ts`
Expected: both FAIL, with an error mentioning that `campus.buildings` (or `areas`) could not be found.

- [ ] **Step 4: Write the migration**

Create `supabase/migrations/20261110100000_campus_places.sql`:

```sql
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
```

- [ ] **Step 5: Apply the migration and run the tests**

Run: `npx supabase migration up`
Expected: `Applying migration 20261110100000_campus_places.sql...` and no error.

Run: `npx tsx --test --test-name-pattern="campus structure|guards manage areas" supabase/tests/campus.test.ts`
Expected: both PASS.

Run: `npm run test:db`
Expected: every test PASS (nothing else changed yet).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261110100000_campus_places.sql supabase/tests/campus.test.ts
git commit -m "Add campus buildings, floors and areas tables"
```

---

### Task 2: A report's place (building, floor, area)

**Files:**
- Create: `supabase/migrations/20261110101000_campus_item_places.sql`
- Modify: `supabase/tests/campus.test.ts`
- Modify: `e2e/tests/navigation.spec.ts:9`, `e2e/tests/navigation.spec.ts:30`, `e2e/tests/map-assistant.spec.ts:1-22`

**Interfaces:**
- Consumes: the three tables from Task 1.
- Produces: columns `campus.items.building_code text`, `floor_level int`, `area_id uuid`; `campus_private.place_label(b text, lvl int, area uuid) returns text`; `campus_private.place_legacy_items() returns int`. Clients insert and update `building_code`, `floor_level`, `area_id` and can no longer write `location`. Error messages: `Choose where on campus`, `Choose a floor`, `That place has no floors`, `That floor is not in this building`, `That area is not on this floor`, `Unknown campus place`.

- [ ] **Step 1: Update the existing test data to use places**

In `supabase/tests/campus.test.ts`, change the `report` helper (near line 59):

```ts
const report = async (who: Session, fields: Record<string, unknown> = {}) => {
  const { data, error } = await who.client
    .from('items')
    .insert({
      type: 'FOUND',
      title: 'Blue water bottle',
      description: 'Steel bottle with a sticker on it',
      category: 'Accessories',
      building_code: 'A2',
      floor_level: 1,
      item_date: today,
      contact_info: 'Library desk',
      ...fields,
    })
    .select()
    .single();
  assert.ifError(error);
  return data as { id: string; title: string; status: string; reporter_name: string; location: string };
};
```

Then replace each remaining `location:` in the file:

| Near line | Old | New |
|---|---|---|
| 112 | `location: 'Library', item_date: today, contact_info: 'x',` | `building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'x',` |
| 146 | `location: 'Library', item_date: today, contact_info: 'x', status: 'RETURNED',` | `building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'x', status: 'RETURNED',` |
| 280 | `category: 'Keys', location: 'Hostel', item_date: today` | `category: 'Keys', building_code: 'BH', floor_level: 0, item_date: today` |
| 359 | `category: 'Electronics', location: 'Canteen',` | `category: 'Electronics', building_code: 'CANTEEN', floor_level: 0,` |
| 366 | `category: 'Electronics', location: 'Canteen',` | `category: 'Electronics', building_code: 'CANTEEN', floor_level: 0,` |
| 378 | `category: 'Electronics', location: 'Labs',` | `category: 'Electronics', building_code: 'A3', floor_level: 2,` |

In the test `map summary is public; insights are guard-only` (Task 3 rewrites it), change only the lookup so it still passes for now:

```ts
  const library = data.find((row: { location: string }) => row.location.startsWith('A2 building'));
```

- [ ] **Step 2: Write the failing tests**

Add to the `// --- campus places` section of `supabase/tests/campus.test.ts`, after the two tests from Task 1:

```ts
test('a new report needs a building and a floor; outdoor places take neither', async () => {
  const base = { type: 'FOUND', title: 'Place rules pen', description: 'Blue ball pen with a cap', category: 'Stationery', item_date: today, contact_info: 'x' };
  const insert = (place: Record<string, unknown>) =>
    finder.client.from('items').insert({ ...base, ...place }).select('location').single();

  assert.match((await insert({})).error!.message, /Choose where on campus/);
  assert.match((await insert({ building_code: 'A3' })).error!.message, /Choose a floor/);
  assert.match((await insert({ building_code: 'A2', floor_level: 5 })).error!.message, /not in this building/);
  assert.match((await insert({ building_code: 'LAWN', floor_level: 0 })).error!.message, /has no floors/);
  assert.match((await insert({ building_code: 'NOPE', floor_level: 0 })).error!.message, /Unknown campus place/);

  assert.equal((await insert({ building_code: 'A3', floor_level: 2 })).data!.location, 'A3 building, 2nd floor');
  assert.equal((await insert({ building_code: 'F', floor_level: -1 })).data!.location, 'F building, Basement');
  assert.equal((await insert({ building_code: 'BASKETBALL' })).data!.location, 'Basketball court');
  assert.equal((await insert({ building_code: 'OTHER' })).data!.location, 'Not sure / somewhere else');
});

test('an area must be on the chosen floor, and the database writes the label', async () => {
  const { data: library } = await anon.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  const item = await report(finder, { title: 'Library label book', category: 'Books', area_id: library!.id });
  assert.equal(item.location, 'A2 building, 1st floor, Library');

  assert.match((await finder.client.from('items').update({ floor_level: 2 }).eq('id', item.id)).error!.message, /area is not on this floor/);
  assert.ok((await finder.client.from('items').update({ location: 'Anywhere I like' }).eq('id', item.id)).error, 'location is not client-writable');
  assert.ok((await finder.client.from('items').insert({
    type: 'FOUND', title: 'Sneaky label', description: 'Trying to write the label', category: 'Keys',
    building_code: 'A2', floor_level: 1, location: 'Moon', item_date: today, contact_info: 'x',
  })).error, 'location cannot be inserted either');

  // Moving the report re-labels it.
  assert.ifError((await finder.client.from('items').update({ building_code: 'GROUND', floor_level: null, area_id: null }).eq('id', item.id)).error);
  assert.equal((await anon.from('items').select('location').eq('id', item.id).single()).data!.location, 'Volleyball / cricket ground');
});

test('renaming an area re-labels its reports; a retired area stays on old reports only', async () => {
  const area = (await guard.client.from('areas').insert({ building_code: 'A3', level: 3, name: `Lab A ${run}` }).select().single()).data!;
  const item = await report(finder, { title: 'Area rename charger', category: 'Electronics', building_code: 'A3', floor_level: 3, area_id: area.id });

  assert.ifError((await guard.client.from('areas').update({ name: `Lab B ${run}` }).eq('id', area.id)).error);
  assert.equal((await anon.from('items').select('location').eq('id', item.id).single()).data!.location, `A3 building, 3rd floor, Lab B ${run}`);

  assert.ifError((await guard.client.from('areas').update({ active: false }).eq('id', area.id)).error);
  // The old report can still be edited...
  assert.ifError((await finder.client.from('items').update({ title: 'Area rename charger (white)' }).eq('id', item.id)).error);
  // ...but nobody can newly pick the retired area.
  const fresh = await finder.client.from('items').insert({
    type: 'FOUND', title: 'Retired area pen', description: 'Pen left in a retired area', category: 'Stationery',
    building_code: 'A3', floor_level: 3, area_id: area.id, item_date: today, contact_info: 'x',
  });
  assert.match(fresh.error!.message, /area is not on this floor/);
});

/** A report as it existed before places: an old location name and no building. */
const legacyReport = async (who: Session, location: string, title: string) => {
  const [row] = await sql.begin(async (tx) => {
    // With the write trigger off, the row looks exactly like one saved before this change.
    await tx`alter table campus.items disable trigger items_before_write`;
    const inserted = await tx`
      insert into campus.items (reporter_id, reporter_name, type, title, description, category, location, item_date, contact_info)
      values (${who.id}, 'Legacy', 'FOUND', ${title}, 'Reported before the campus model existed', 'Other', ${location}, ${today}, 'x')
      returning id`;
    await tx`alter table campus.items enable trigger items_before_write`;
    return inserted;
  });
  return row.id as string;
};

test('old reports are placed only when the old location is unambiguous', async () => {
  const library = await legacyReport(finder, 'Library', `Legacy library ${run}`);
  const canteen = await legacyReport(finder, 'Canteen Area', `Legacy canteen ${run}`);
  const hostel = await legacyReport(finder, 'Hostel', `Legacy hostel ${run}`);
  const parking = await legacyReport(finder, 'Parking', `Legacy parking ${run}`);
  const [{ updated_at: before }] = await sql`select updated_at from campus.items where id = ${library}`;

  await sql`select campus_private.place_legacy_items()`;

  const rows = await sql`select id, location, building_code, floor_level, updated_at from campus.items where id in ${sql([library, canteen, hostel, parking])}`;
  const byId = new Map(rows.map((row) => [row.id as string, row]));
  assert.equal(byId.get(library)!.location, 'A2 building, 1st floor, Library');
  assert.deepEqual(byId.get(library)!.updated_at, before, 'placing old reports does not touch updated_at');
  assert.equal(byId.get(canteen)!.building_code, 'CANTEEN');
  assert.equal(byId.get(canteen)!.floor_level, null, 'the canteen spans two floors, so no floor is guessed');
  assert.equal(byId.get(canteen)!.location, 'Canteen building');
  assert.equal(byId.get(hostel)!.building_code, null);
  assert.equal(byId.get(hostel)!.location, 'Hostel', 'ambiguous places keep their old text');
  assert.equal(byId.get(parking)!.location, 'Parking');

  // An unplaced report still works everywhere.
  assert.ifError((await finder.client.from('items').update({ title: `Legacy hostel ${run} (edited)` }).eq('id', hostel)).error);
  assert.equal((await anon.from('items').select('location').eq('id', hostel).single()).data!.location, 'Hostel');
  assert.ifError((await finder.client.rpc('set_item_status', { item_id: parking, new_status: 'RETURNED' })).error);
  assert.equal((await anon.from('items').select('location, status').eq('id', parking).single()).data!.location, 'Parking');
  // A half-placed one (canteen, no floor) can be edited without choosing a floor.
  assert.ifError((await finder.client.from('items').update({ title: `Legacy canteen ${run} (edited)` }).eq('id', canteen)).error);

  // Placing it later applies the normal rules.
  assert.match((await finder.client.from('items').update({ building_code: 'BH' }).eq('id', hostel)).error!.message, /Choose a floor/);
  assert.ifError((await finder.client.from('items').update({ building_code: 'BH', floor_level: 2 }).eq('id', hostel)).error);
  assert.equal((await anon.from('items').select('location').eq('id', hostel).single()).data!.location, "Boys' hostel, 2nd floor");
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx tsx --test --test-name-pattern="new report needs|area must be|renaming an area|old reports are placed" supabase/tests/campus.test.ts`
Expected: all four FAIL. The first fails with a message that column `building_code` does not exist.

- [ ] **Step 4: Write the migration**

Create `supabase/migrations/20261110101000_campus_item_places.sql`:

```sql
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

select campus_private.place_legacy_items();

-- Clients write the place, never the label.
revoke insert (location), update (location) on campus.items from authenticated;
grant insert (building_code, floor_level, area_id) on campus.items to authenticated;
grant update (building_code, floor_level, area_id) on campus.items to authenticated;

notify pgrst, 'reload schema';
```

- [ ] **Step 5: Apply the migration and run the tests**

Run: `npx supabase migration up`
Expected: `Applying migration 20261110101000_campus_item_places.sql...` and no error.

Run: `npm run test:db`
Expected: every test PASS, including the four new ones.

- [ ] **Step 6: Fix the browser tests' direct inserts**

These tests insert reports through the API, so they must send a place. They are not run in this task.

`e2e/tests/navigation.spec.ts` line 9, replace `location: 'Library',` with `building_code: 'A2', floor_level: 1,`.

`e2e/tests/navigation.spec.ts` line 30, replace `location: 'Canteen',` with `building_code: 'CANTEEN', floor_level: 0,`.

`e2e/tests/map-assistant.spec.ts`, replace lines 1-22 (the imports and `postFoundReport`) with:

```ts
import { expect, test } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PUBLISHABLE_KEY, SUPABASE_URL } from '../env';
import { PASSWORD, clientFor, emailFor, registerViaApi } from './helpers';

/** The library: A2 building, 1st floor, area "Library". */
const libraryPlace = async (client: SupabaseClient) => {
  const { data, error } = await client.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  expect(error).toBeNull();
  return { building_code: 'A2', floor_level: 1, area_id: data!.id as string };
};

/** A finder posts a found report in the library and runs embed-item, like the app does. */
const postFoundReport = async (name: string, body: Record<string, string>) => {
  await registerViaApi(null, name);
  const client = await clientFor(name);
  const { data, error } = await client
    .from('items')
    .insert({
      type: 'FOUND',
      item_date: new Date().toISOString().slice(0, 10),
      contact_info: 'Guard desk',
      ...(await libraryPlace(client)),
      ...body,
    })
    .select('id')
    .single();
  expect(error).toBeNull();
  const token = (await client.auth.getSession()).data.session!.access_token;
  const embedded = await fetch(`${SUPABASE_URL}/functions/v1/embed-item`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: data!.id }),
  });
  expect(embedded.status).toBe(200);
};
```

In the same file, delete the two `location: 'Library',` lines inside the calls to `postFoundReport` (near lines 29 and 49).

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261110101000_campus_item_places.sql supabase/tests/campus.test.ts e2e/tests/navigation.spec.ts e2e/tests/map-assistant.spec.ts
git commit -m "Store a building, floor and area on each report"
```

---

### Task 3: Heat by place, hot spots by building, match bonus by building

**Files:**
- Create: `supabase/migrations/20261110102000_campus_heat.sql`
- Modify: `supabase/tests/campus.test.ts` (the test `map summary is public; insights are guard-only`, near line 313)

**Interfaces:**
- Consumes: `campus.items.building_code`, `floor_level`, `area_id` from Task 2.
- Produces: `campus.campus_heat(report_type text default null, status_filter text default 'OPEN', days int default null) returns table (building_code text, floor_level int, area_id uuid, total bigint, lost bigint, found bigint)`, callable by `anon` and `authenticated`. `campus.map_summary` no longer exists. `guard_analytics().hot_spots` labels are building names, with `Not placed` for old reports.

- [ ] **Step 1: Write the failing test**

In `supabase/tests/campus.test.ts`, replace the whole test `map summary is public; insights are guard-only` with:

```ts
test('campus heat is public and counts by place; insights are guard-only', async () => {
  type Heat = { building_code: string | null; floor_level: number | null; area_id: string | null; total: number; lost: number; found: number };
  const { data: library } = await anon.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  const heat = async (args: Record<string, unknown>) => {
    const { data, error } = await anon.rpc('campus_heat', args);
    assert.ifError(error);
    return data as Heat[];
  };
  const totalAt = (rows: Heat[], match: (row: Heat) => boolean) =>
    rows.filter(match).reduce((sum, row) => sum + Number(row.total), 0);
  const inLibrary = (row: Heat) => row.area_id === library!.id;
  const onCourt = (row: Heat) => row.building_code === 'BASKETBALL';

  const before = await heat({ status_filter: 'ALL' });
  await report(finder, { type: 'LOST', title: 'Heat test glasses', area_id: library!.id });
  await report(finder, { title: 'Heat test bottle', building_code: 'BASKETBALL', floor_level: null });
  const after = await heat({ status_filter: 'ALL' });

  assert.equal(totalAt(after, inLibrary), totalAt(before, inLibrary) + 1);
  assert.equal(totalAt(after, onCourt), totalAt(before, onCourt) + 1);
  const libraryRow = after.find(inLibrary)!;
  assert.equal(libraryRow.building_code, 'A2');
  assert.equal(libraryRow.floor_level, 1);
  assert.equal(Number(libraryRow.total), Number(libraryRow.lost) + Number(libraryRow.found));
  assert.equal(after.find(onCourt)!.floor_level, null);

  const lostOnly = await heat({ report_type: 'LOST', status_filter: 'OPEN' });
  assert.ok(lostOnly.length > 0);
  assert.ok(lostOnly.every((row) => Number(row.found) === 0));
  assert.ok((await anon.rpc('map_summary', { status_filter: 'ALL' })).error, 'the old map function is gone');

  const insights = await guard.client.rpc('guard_analytics', { weeks: 8 });
  assert.equal(insights.data.weekly.length, 8);
  assert.ok(insights.data.returned >= 1);
  assert.ok(
    insights.data.hot_spots.some((spot: { label: string }) => spot.label === 'A2 building'),
    `hot spots are grouped by building, got ${JSON.stringify(insights.data.hot_spots)}`
  );
  assert.ok((await finder.client.rpc('guard_analytics', {})).error);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx tsx --test --test-name-pattern="campus heat is public" supabase/tests/campus.test.ts`
Expected: FAIL with an error that function `campus.campus_heat` could not be found.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261110102000_campus_heat.sql`:

```sql
-- =============================================================================
-- Heat by place for the 3D campus model, and the two functions that used the
-- old location names.
-- =============================================================================

drop function campus.map_summary(text, text, int);

-- Reports per (building, floor, area). The frontend rolls these up to floors
-- and buildings. Runs as the caller: reports are publicly readable.
-- status_filter: OPEN, CLAIMED, RETURNED, ARCHIVED or ALL.
create or replace function campus.campus_heat(report_type text default null, status_filter text default 'OPEN', days int default null)
returns table (building_code text, floor_level int, area_id uuid, total bigint, lost bigint, found bigint)
language sql stable security invoker set search_path = '' as $$
  select i.building_code, i.floor_level, i.area_id,
         count(*) as total,
         count(*) filter (where i.type = 'LOST') as lost,
         count(*) filter (where i.type = 'FOUND') as found
  from campus.items i
  where (report_type is null or i.type = report_type)
    and (status_filter = 'ALL' or i.status = status_filter)
    and (days is null or days <= 0 or i.created_at >= now() - make_interval(days => least(days, 3650)))
  group by i.building_code, i.floor_level, i.area_id
$$;
revoke execute on function campus.campus_heat(text, text, int) from public;
grant execute on function campus.campus_heat(text, text, int) to anon, authenticated;

-- Same as before except hot_spots, which now groups by building.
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
    'hot_spots', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'count', n) order by n desc)
                           from (select coalesce(b.name, 'Not placed') as label, count(*) n
                                 from campus.items i
                                 left join campus.buildings b on b.code = i.building_code
                                 group by 1 order by n desc limit 6) l), '[]'),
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

-- Same as before except the same-place boost, which now compares buildings.
-- "Not sure / somewhere else" and unplaced old reports earn no boost.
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
    select i.id, i.title, i.reporter_id, i.building_code, i.item_date,
           1 - (e.embedding operator(extensions.<=>) my_vec) as similarity
    from campus_private.item_embeddings e
    join campus.items i on i.id = e.item_id
    where i.status = 'OPEN' and i.type <> me.type and i.category = me.category and i.reporter_id <> me.reporter_id
    order by e.embedding operator(extensions.<=>) my_vec
    limit 50
  loop
    strength := candidate.similarity
      + case when me.building_code is not null and me.building_code <> 'OTHER'
                  and candidate.building_code = me.building_code then 0.03 else 0 end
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

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Apply the migration and run the tests**

Run: `npx supabase migration up`
Expected: `Applying migration 20261110102000_campus_heat.sql...` and no error.

Run: `npm run test:db`
Expected: every test PASS, including `campus heat is public...` and the existing `meaning-based matching alerts the owner even with different words` (which exercises the rewritten match function).

Run: `npx supabase db advisors --level warn`
Expected: no new warnings for `campus.buildings`, `campus.floors`, `campus.areas` or `campus.items`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261110102000_campus_heat.sql supabase/tests/campus.test.ts
git commit -m "Count reports by building, floor and area"
```

---

### Task 4: The chat helper understands places

**Files:**
- Modify: `supabase/functions/_shared/assistantParser.ts`
- Create: `supabase/functions/_shared/assistantParser.test.ts`
- Modify: `supabase/functions/assistant/index.ts`
- Modify: `supabase/tests/campus.test.ts` (import, one new test, the test `the chat assistant finds reports by meaning`)
- Modify: `package.json` (root), `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: building codes and levels seeded in Task 1.
- Produces, from `assistantParser.ts`: `PLACES: Record<string, { name: string; levels: number[] }>`, `PLACE_ALIASES`, `floorLabel(level)`, `parseLevel(text)`, `parseLevelAnswer(text)`, `parsePlace(text): PlaceRef | undefined`, `describePlace(draft)`, `sanitizeDraft(value): AssistantDraft`, `composeReply(draft, matchCount, lastText?)`. `AssistantDraft` now has `building?: string; level?: number; area?: string` instead of `location`. `missingFields` returns names from `type`, `category`, `building`, `level`, `itemDate`. The `assistant` Edge Function's JSON response keeps its shape (`draft`, `missing`, `reply`, `matches`).

- [ ] **Step 1: Write the failing parser tests**

Create `supabase/functions/_shared/assistantParser.test.ts`:

```ts
/**
 * The chat helper's reading of places. No database needed:
 *   npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLACES,
  PLACE_ALIASES,
  composeReply,
  missingFields,
  parseLevel,
  parsePlace,
  sanitizeDraft,
  updateDraft,
} from './assistantParser.ts';

const NOW = new Date(2026, 10, 10);

test('named spots resolve to their building, floor and area', () => {
  assert.deepEqual(parsePlace('I lost my grey casio calculator in the library yesterday'), { building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(parsePlace('left it in the reading hall'), { building: 'A2', level: 1, area: 'Reading hall' });
  assert.deepEqual(parsePlace('left it in the gym'), { building: 'F', level: -1, area: 'Gym' });
  assert.deepEqual(parsePlace('found near the main auditorium'), { building: 'F', level: 0, area: 'Main auditorium' });
  assert.deepEqual(parsePlace('at the T&P office'), { building: 'A1', level: 1, area: 'T&P office' });
  assert.deepEqual(parsePlace('in the fab lab'), { building: 'FABLAB', level: 0, area: 'Fab Lab' });
  assert.deepEqual(parsePlace('robotics workshop'), { building: 'EDC', level: 0, area: 'Robotics club workshop' });
});

test('a building, with or without a floor', () => {
  assert.deepEqual(parsePlace('lost on the second floor of A3'), { building: 'A3', level: 2 });
  assert.deepEqual(parsePlace('f building 3rd floor'), { building: 'F', level: 3 });
  assert.deepEqual(parsePlace('found on the ground floor of a2'), { building: 'A2', level: 0 });
  assert.deepEqual(parsePlace('near a2 library'), { building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(parsePlace('girls hostel 2nd floor'), { building: 'GH', level: 2 });
  assert.deepEqual(parsePlace("in the boys' hostel"), { building: 'BH' });
  assert.deepEqual(parsePlace('lost it in the canteen'), { building: 'CANTEEN' });
});

test('a floor the building does not have is ignored', () => {
  assert.deepEqual(parsePlace('found in a1 basement'), { building: 'A1' });
  assert.deepEqual(parsePlace('A2 5th floor'), { building: 'A2' });
});

test('outdoor places need no floor', () => {
  assert.deepEqual(parsePlace('left on the cricket ground'), { building: 'GROUND' });
  assert.deepEqual(parsePlace('at the basketball court'), { building: 'BASKETBALL' });
  assert.deepEqual(parsePlace('on the lawn'), { building: 'LAWN' });
  assert.deepEqual(parsePlace('near the main gate'), { building: 'GATE' });
});

test('item words are not mistaken for places', () => {
  assert.deepEqual(parsePlace('lost my library card in the canteen'), { building: 'CANTEEN' });
  assert.deepEqual(parsePlace('gym bag lost in a3'), { building: 'A3' });
  assert.equal(parsePlace('lost my cricket bat'), undefined);
  assert.equal(parsePlace('somewhere in the hostel'), undefined);
  assert.equal(parsePlace('I lost my wallet'), undefined);
});

test('floors are read in words and numbers', () => {
  assert.equal(parseLevel('on the first floor'), 1);
  assert.equal(parseLevel('4th floor corridor'), 4);
  assert.equal(parseLevel('floor 3'), 3);
  assert.equal(parseLevel('in the basement'), -1);
  assert.equal(parseLevel('ground floor'), 0);
  assert.equal(parseLevel('on the cricket ground'), undefined);
});

test('the conversation asks for the floor, then accepts a short answer', () => {
  const first = 'I lost my black wallet in A3 yesterday';
  let draft = updateDraft({}, first, NOW);
  assert.equal(draft.building, 'A3');
  assert.equal(draft.level, undefined);
  assert.deepEqual(missingFields(draft), ['level']);
  assert.match(composeReply(draft, 0, first), /Which floor of the A3 building\?/);

  draft = updateDraft(draft, '2', NOW);
  assert.equal(draft.level, 2);
  assert.deepEqual(missingFields(draft), []);
  assert.match(composeReply(draft, 0, '2'), /at A3 building, 2nd floor/);
});

test('a short floor answer the building does not have is not accepted', () => {
  const draft = updateDraft({ type: 'LOST', category: 'Keys', building: 'A2', itemDate: '2026-11-09' }, '5', NOW);
  assert.equal(draft.level, undefined);
  assert.deepEqual(missingFields(draft), ['level']);
});

test('a bare "hostel" asks which one', () => {
  const text = 'I found keys in the hostel today';
  const draft = updateDraft({}, text, NOW);
  assert.equal(draft.building, undefined);
  assert.match(composeReply(draft, 0, text), /Which hostel/);
});

test('an outdoor place completes the draft without a floor', () => {
  const text = 'found a bottle on the lawn today';
  const draft = updateDraft({}, text, NOW);
  assert.equal(draft.building, 'LAWN');
  assert.deepEqual(missingFields(draft), []);
  assert.match(composeReply(draft, 0, text), /at Lawn/);
});

test('a draft sent back by the browser is cleaned', () => {
  assert.deepEqual(sanitizeDraft({ type: 'LOST', building: 'A2', level: 1, area: ' Library ' }), { type: 'LOST', building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(sanitizeDraft({ building: 'constructor', level: 1 }), {});
  assert.deepEqual(sanitizeDraft({ building: 'A2', level: 7, area: 'Library' }), { building: 'A2' });
  assert.deepEqual(sanitizeDraft({ building: 'A2', level: '1' }), { building: 'A2' });
  assert.deepEqual(sanitizeDraft({ building: 'LAWN', level: 0 }), { building: 'LAWN' });
  assert.deepEqual(sanitizeDraft({ location: 'Library' }), {});
  assert.deepEqual(sanitizeDraft('nonsense'), {});
});

test('every alias points at a real place and floor', () => {
  for (const [phrase, place] of PLACE_ALIASES) {
    const known = PLACES[place.building];
    assert.ok(known, `${phrase}: unknown building ${place.building}`);
    if (place.level !== undefined) assert.ok(known.levels.includes(place.level), `${phrase}: ${place.building} has no level ${place.level}`);
    if (place.area !== undefined) assert.notEqual(place.level, undefined, `${phrase}: an area needs a floor`);
  }
});
```

Add the script to the root `package.json` `scripts` block:

```json
    "test:db": "tsx --test supabase/tests/*.test.ts",
    "test:unit": "tsx --test supabase/functions/_shared/*.test.ts"
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:unit`
Expected: FAIL at import, because `assistantParser.ts` does not export `PLACES`.

- [ ] **Step 3: Rewrite the place handling in the parser**

Edit `supabase/functions/_shared/assistantParser.ts`.

Replace lines 4-8 (the constants and types at the top) with:

```ts
export const ITEM_CATEGORIES = ['Electronics', 'ID Cards', 'Wallets', 'Keys', 'Books', 'Study Material', 'Stationery', 'Bags', 'Clothing', 'Accessories', 'Other'] as const;
export type ItemType = 'LOST' | 'FOUND';
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/**
 * Campus places the helper understands: building code -> name and levels
 * (-1 basement, 0 ground...). Outdoor places have no levels. Kept in sync
 * with campus.buildings / campus.floors; a database test compares the two.
 */
export const PLACES: Record<string, { name: string; levels: number[] }> = {
  A1: { name: 'A1 building', levels: [0, 1, 2, 3, 4, 5] },
  A2: { name: 'A2 building', levels: [0, 1, 2, 3] },
  A3: { name: 'A3 building', levels: [0, 1, 2, 3, 4, 5] },
  F: { name: 'F building', levels: [-1, 0, 1, 2, 3, 4, 5] },
  CANTEEN: { name: 'Canteen building', levels: [0, 1, 2, 3, 4, 5] },
  GH: { name: "Girls' hostel", levels: [0, 1, 2, 3, 4, 5] },
  BH: { name: "Boys' hostel", levels: [0, 1, 2, 3, 4, 5] },
  FABLAB: { name: 'Fab Lab', levels: [0] },
  EDC: { name: 'Sports dept / EDC', levels: [0] },
  BASKETBALL: { name: 'Basketball court', levels: [] },
  GROUND: { name: 'Volleyball / cricket ground', levels: [] },
  LAWN: { name: 'Lawn', levels: [] },
  GATE: { name: 'Main gate', levels: [] },
  OTHER: { name: 'Not sure / somewhere else', levels: [] },
};

export const floorLabel = (level: number) =>
  level < 0 ? 'Basement' : level === 0 ? 'Ground floor' : level === 1 ? '1st floor' : level === 2 ? '2nd floor' : level === 3 ? '3rd floor' : `${level}th floor`;

/** A place the helper picked out. `area` is an area name on that floor. */
export interface PlaceRef {
  building: string;
  level?: number;
  area?: string;
}
```

Replace the `AssistantDraft` interface with:

```ts
export interface AssistantDraft {
  type?: ItemType;
  category?: ItemCategory;
  /** A code from PLACES. */
  building?: string;
  level?: number;
  /** An area name on that floor, e.g. "Library". */
  area?: string;
  /** yyyy-mm-dd */
  itemDate?: string;
  title?: string;
  description?: string;
}
```

Replace the whole `LOCATION_ALIASES` constant (the comment line above it too) with:

```ts
/**
 * Phrase -> place. Order matters: the first phrase found in the message
 * wins. Building codes come first so "gym bag lost in a3" means A3; later
 * hits in the same building fill in a floor or area ("a2 library").
 * The optional third entry lists following words that mean the phrase is
 * an item, not a place ("library card", "gym bag").
 */
export const PLACE_ALIASES: [string, PlaceRef, string[]?][] = [
  ['a1', { building: 'A1' }],
  ['a2', { building: 'A2' }],
  ['a3', { building: 'A3' }],
  ['f building', { building: 'F' }],
  ['f block', { building: 'F' }],
  ['reading hall', { building: 'A2', level: 1, area: 'Reading hall' }],
  ['reading room', { building: 'A2', level: 1, area: 'Reading hall' }],
  ['library', { building: 'A2', level: 1, area: 'Library' }, ['card', 'book', 'books']],
  ['main auditorium', { building: 'F', level: 0, area: 'Main auditorium' }],
  ['auditorium', { building: 'F', level: 0, area: 'Main auditorium' }],
  ['table tennis', { building: 'F', level: -1, area: 'Table tennis' }, ['bat', 'racket', 'ball']],
  ['gymnasium', { building: 'F', level: -1, area: 'Gym' }],
  ['gym', { building: 'F', level: -1, area: 'Gym' }, ['bag', 'bottle', 'shoes', 'gloves']],
  ['admin office', { building: 'A1', level: 1, area: 'Admin office' }],
  ['admin block', { building: 'A1', level: 1, area: 'Admin office' }],
  ['placement office', { building: 'A1', level: 1, area: 'T&P office' }],
  ['placement cell', { building: 'A1', level: 1, area: 'T&P office' }],
  ['t&p', { building: 'A1', level: 1, area: 'T&P office' }],
  ['tnp', { building: 'A1', level: 1, area: 'T&P office' }],
  ['fab lab', { building: 'FABLAB', level: 0, area: 'Fab Lab' }],
  ['fablab', { building: 'FABLAB', level: 0, area: 'Fab Lab' }],
  ['robotics', { building: 'EDC', level: 0, area: 'Robotics club workshop' }],
  ['sports department', { building: 'EDC', level: 0, area: 'Sports department' }],
  ['sports dept', { building: 'EDC', level: 0, area: 'Sports department' }],
  ['edc', { building: 'EDC', level: 0, area: 'EDC' }],
  ['canteen', { building: 'CANTEEN' }],
  ['cafeteria', { building: 'CANTEEN' }],
  ['cafe', { building: 'CANTEEN' }],
  ['food court', { building: 'CANTEEN' }],
  ['mess', { building: 'CANTEEN' }],
  ['girls hostel', { building: 'GH' }],
  ["girls' hostel", { building: 'GH' }],
  ["girl's hostel", { building: 'GH' }],
  ['ladies hostel', { building: 'GH' }],
  ['boys hostel', { building: 'BH' }],
  ["boys' hostel", { building: 'BH' }],
  ["boy's hostel", { building: 'BH' }],
  ['basketball court', { building: 'BASKETBALL' }],
  ['volleyball court', { building: 'GROUND' }],
  ['volleyball ground', { building: 'GROUND' }],
  ['cricket ground', { building: 'GROUND' }],
  ['cricket nets', { building: 'GROUND' }],
  ['sports ground', { building: 'GROUND' }],
  ['playground', { building: 'GROUND' }],
  ['ground', { building: 'GROUND' }, ['floor']],
  ['lawn', { building: 'LAWN' }],
  ['garden', { building: 'LAWN' }],
  ['main gate', { building: 'GATE' }],
  ['gate', { building: 'GATE' }],
];
```

Immediately after the existing `wordRegex` definition, add:

```ts
/** Like wordRegex, but not when one of `not` follows ("library card"). */
const aliasRegex = (phrase: string, not?: string[]) =>
  new RegExp(`${wordRegex(phrase).source}${not ? `(?! (?:${not.map(escapeRegex).join('|')})(?=$|[^a-z0-9]))` : ''}`);
```

Replace the `parseLocation` function with:

```ts
const ORDINALS: Record<string, number> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };

/** A floor mentioned in a sentence: "second floor", "4th floor", "floor 3", "basement". */
export const parseLevel = (text: string): number | undefined => {
  const t = normalize(text);
  if (/\bbasement\b/.test(t)) return -1;
  if (/\bground floor\b/.test(t)) return 0;
  const named = /\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th) floor\b/.exec(t);
  if (named) return ORDINALS[named[1]];
  const numbered = /\bfloor (?:no\.? ?|number )?(\d)\b/.exec(t) ?? /\b(\d)(?:st|nd|rd|th) floor\b/.exec(t);
  return numbered ? Number(numbered[1]) : undefined;
};

/** As parseLevel, plus one-word answers to "Which floor?": "2", "second", "ground". */
export const parseLevelAnswer = (text: string): number | undefined => {
  const said = parseLevel(text);
  if (said !== undefined) return said;
  const bare = /^(ground|basement|first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|\d)$/.exec(text.trim().toLowerCase());
  if (!bare) return undefined;
  if (bare[1] === 'ground') return 0;
  if (bare[1] === 'basement') return -1;
  return ORDINALS[bare[1]] ?? Number(bare[1]);
};

export const parsePlace = (text: string): PlaceRef | undefined => {
  const t = normalize(text);
  const hits = PLACE_ALIASES.filter(([phrase, , not]) => aliasRegex(phrase, not).test(t)).map(([, place]) => place);
  if (hits.length === 0) return undefined;

  const place: PlaceRef = { ...hits[0] };
  for (const other of hits.slice(1)) {
    if (other.building !== place.building) continue;
    if (place.level === undefined && other.level !== undefined) place.level = other.level;
    if (place.area === undefined && other.area !== undefined && other.level === place.level) place.area = other.area;
  }

  const levels = PLACES[place.building].levels;
  if (place.level === undefined) {
    const said = parseLevel(text);
    if (said !== undefined && levels.includes(said)) place.level = said;
    else if (levels.length === 1) place.level = levels[0];
  }
  return place;
};

/** "Library, A2 building, 1st floor" - how the helper says a place back. */
export const describePlace = (draft: Pick<AssistantDraft, 'building' | 'level' | 'area'>): string | undefined => {
  if (!draft.building || !Object.hasOwn(PLACES, draft.building)) return undefined;
  const name = PLACES[draft.building].name;
  return [draft.area === name ? undefined : draft.area, name, draft.level === undefined ? undefined : floorLabel(draft.level)]
    .filter(Boolean)
    .join(', ');
};
```

Replace `updateDraft`, `missingFields`, `FIELD_QUESTIONS` and `composeReply` (everything from the `/** Reads one message...` comment to the end of the file) with:

```ts
/** Reads one message and merges it over what the conversation already knows. */
export const updateDraft = (previous: AssistantDraft, text: string, now = new Date()): AssistantDraft => {
  const merged: AssistantDraft = { ...previous };
  const category = parseCategory(text);
  const type = parseType(text);
  const itemDate = parseDate(text, now);
  const title = buildTitle(text, category?.phrase);
  if (type) merged.type = type;
  if (category) merged.category = category.value;
  if (itemDate) merged.itemDate = itemDate;
  if (title) merged.title = title;

  const place = parsePlace(text);
  if (place) {
    merged.building = place.building;
    delete merged.level;
    delete merged.area;
    if (place.level !== undefined) merged.level = place.level;
    if (place.area !== undefined) merged.area = place.area;
  } else if (merged.building && merged.level === undefined) {
    // Answering "Which floor?" with just "2nd floor" or "2".
    const level = parseLevelAnswer(text);
    if (level !== undefined && PLACES[merged.building]?.levels.includes(level)) merged.level = level;
  }

  const trimmed = text.trim().replace(/\s+/g, ' ');
  merged.description = [previous.description, trimmed].filter(Boolean).join(' ').slice(0, 1000);
  return merged;
};

const needsLevel = (draft: AssistantDraft) =>
  Boolean(draft.building && PLACES[draft.building]?.levels.length && draft.level === undefined);

export const missingFields = (draft: AssistantDraft): string[] => {
  const missing: string[] = [];
  if (!draft.type) missing.push('type');
  if (!draft.category) missing.push('category');
  if (!draft.building) missing.push('building');
  else if (needsLevel(draft)) missing.push('level');
  if (!draft.itemDate) missing.push('itemDate');
  return missing;
};

/** Keeps only valid, known values from the draft the browser sends back. */
export const sanitizeDraft = (value: unknown): AssistantDraft => {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const draft: AssistantDraft = {};
  if (raw.type === 'LOST' || raw.type === 'FOUND') draft.type = raw.type;
  if ((ITEM_CATEGORIES as readonly unknown[]).includes(raw.category)) draft.category = raw.category as ItemCategory;
  if (typeof raw.building === 'string' && Object.hasOwn(PLACES, raw.building)) {
    draft.building = raw.building;
    if (typeof raw.level === 'number' && PLACES[raw.building].levels.includes(raw.level)) draft.level = raw.level;
    if (draft.level !== undefined && typeof raw.area === 'string' && raw.area.trim()) draft.area = raw.area.trim().slice(0, 60);
  }
  if (typeof raw.itemDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.itemDate)) draft.itemDate = raw.itemDate;
  if (typeof raw.title === 'string') draft.title = raw.title.slice(0, 100);
  if (typeof raw.description === 'string') draft.description = raw.description.slice(0, 1000);
  return draft;
};

const FIELD_QUESTIONS: Record<string, string> = {
  type: 'Did you lose this, or did you find it?',
  category: `What kind of item is it? (for example: ${ITEM_CATEGORIES.slice(0, 5).join(', ').toLowerCase()}…)`,
  building: 'Where on campus? (for example: A1, A2, A3, F building, the library, the canteen, a hostel…)',
  itemDate: 'When was it? (today, yesterday, last Friday, 12 Nov…)',
};

const questionFor = (field: string, draft: AssistantDraft, lastText: string) => {
  if (field === 'building' && /(?:^|[^a-z0-9])hostels?(?=$|[^a-z0-9])/.test(normalize(lastText))) {
    return "Which hostel: the girls' hostel or the boys' hostel?";
  }
  if (field === 'level' && draft.building) {
    const place = PLACES[draft.building];
    return `Which floor of the ${place.name}? (${place.levels.map(floorLabel).join(', ').toLowerCase()})`;
  }
  return FIELD_QUESTIONS[field];
};

/** The assistant's reply text for the current state of the conversation. */
export const composeReply = (draft: AssistantDraft, matchCount: number, lastText = '') => {
  const known: string[] = [];
  if (draft.title || draft.category) known.push(draft.title ? `"${draft.title}"` : `something in ${draft.category}`);
  const place = describePlace(draft);
  if (place) known.push(`at ${place}`);
  if (draft.itemDate) known.push(`on ${draft.itemDate}`);
  const verb = draft.type === 'LOST' ? 'You lost' : draft.type === 'FOUND' ? 'You found' : 'Noted';
  const summary = known.length ? `${verb} ${known.join(' ')}.` : "I couldn't pick out the item yet.";

  const missing = missingFields(draft);
  const matches =
    matchCount > 0
      ? ` I found ${matchCount} ${draft.type === 'FOUND' ? 'lost report' : 'report'}${matchCount === 1 ? '' : 's'} that could match - take a look below.`
      : draft.category
        ? ' No matching reports yet.'
        : '';
  const next = missing.length ? ` ${questionFor(missing[0], draft, lastText)}` : ' Everything I need is here - you can create the report now.';
  return `${summary}${matches}${next}`;
};
```

- [ ] **Step 4: Run the parser tests**

Run: `npm run test:unit`
Expected: all 12 tests PASS.

- [ ] **Step 5: Use the new parser API in the Edge Function**

In `supabase/functions/assistant/index.ts`, replace lines 4-27 (the import block and the `readDraft` function) with:

```ts
import { composeReply, missingFields, sanitizeDraft, updateDraft } from '../_shared/assistantParser.ts';
import { callerClient, corsHeaders, embed, getCaller, json, toVector } from '../_shared/clients.ts';
import { allow, cached, callerKey, hashKey } from '../_shared/redis.ts';
```

Replace the line `const draft = updateDraft(readDraft(body.draft), text);` with:

```ts
  const draft = updateDraft(sanitizeDraft(body.draft), text);
```

Replace `reply: composeReply(draft, matches.length),` with:

```ts
    reply: composeReply(draft, matches.length, text),
```

- [ ] **Step 6: Add the database-side tests**

In `supabase/tests/campus.test.ts`, add to the imports at the top:

```ts
import { PLACES } from '../functions/_shared/assistantParser.ts';
```

Add to the `// --- campus places` section:

```ts
test("the chat helper's place list matches the database", async () => {
  const { data: buildings } = await anon.from('buildings').select('code, name');
  const { data: floors } = await anon.from('floors').select('building_code, level').order('level');
  const fromDatabase = Object.fromEntries(
    buildings!.map((building) => [
      building.code,
      { name: building.name, levels: floors!.filter((floor) => floor.building_code === building.code).map((floor) => floor.level) },
    ])
  );
  assert.deepEqual(fromDatabase, PLACES);
});
```

In the test `the chat assistant finds reports by meaning`, add three assertions after the `category` assertion:

```ts
  assert.equal(chat.data.draft.building, 'CANTEEN');
  assert.deepEqual(chat.data.missing, ['level']);
  assert.match(chat.data.reply, /Which floor of the Canteen building\?/);
```

- [ ] **Step 7: Run the database tests**

Run: `npm run test:db`
Expected: every test PASS. The local stack reloads Edge Functions from disk (`policy = "per_worker"` in `supabase/config.toml`). If the assistant test still shows the old reply, restart the stack with `npm run db:stop` then `npm run db:start` and run again.

- [ ] **Step 8: Run the unit tests in CI**

In `.github/workflows/ci.yml`, in the `supabase` job, add a step after `- run: npm ci` and before `- run: npx supabase start`:

```yaml
      - run: npm run test:unit
```

- [ ] **Step 9: Commit**

```bash
git add supabase/functions/_shared/assistantParser.ts supabase/functions/_shared/assistantParser.test.ts supabase/functions/assistant/index.ts supabase/tests/campus.test.ts package.json .github/workflows/ci.yml
git commit -m "Teach the chat helper buildings, floors and areas"
```

---

### Task 5: Frontend campus logic (types, heat, selection, geometry)

**Files:**
- Modify: `frontend/package.json`, `frontend/vite.config.ts`, `.github/workflows/ci.yml`
- Create: `frontend/src/types/campus.ts`
- Create: `frontend/src/campus/heat.ts`, `frontend/src/campus/heat.test.ts`
- Create: `frontend/src/campus/selection.ts`, `frontend/src/campus/selection.test.ts`
- Create: `frontend/src/campus/geometry.ts`, `frontend/src/campus/geometry.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks (pure TypeScript).
- Produces, from `types/campus.ts`: `PlaceKind`, `UNPLACED_CODE`, `Area`, `Floor`, `Building`, `HeatRow`, `PlaceSelection`, `PlaceFilter`, `PlaceValue`, `EMPTY_PLACE`.
- Produces, from `campus/heat.ts`: `HeatTotals`, `HeatIndex`, `NO_REPORTS`, `floorKey(code, level)`, `buildHeatIndex(rows)`, `scaleMax(max)`, `heatShare(count, max)`, `heatColor(count, max, theme?)`, `HEAT_STOPS`, `NEUTRAL`.
- Produces, from `campus/selection.ts`: `reportCount(n)`, `selectedBuildingCode(selection)`, `selectionToFilter(selection)`, `selectionTotals(selection, index)`, `selectionTitle(selection, buildings)`, `samePlace(a, b)`, `placeForSave(current, initial?)`, `areaOptions(floor, currentAreaId)`, `resolveAreaId(buildings, code, level, name?)`, `buildingOfLabel(label)`.
- Produces, from `campus/geometry.ts`: `Block`, `PlaceShape`, `SHAPES`, `LEVEL_HEIGHT`, `shapeFor(code)`, `blockCorners(block)`, `blocksOverlap(a, b)`, `levelY(level, minLevel, gap)`.

- [ ] **Step 1: Add Vitest**

Run, in `frontend/`: `npm install -D vitest@^5.1.0`

In `frontend/package.json`, add to `scripts`:

```json
    "test": "vitest run",
```

Replace `frontend/vite.config.ts` with:

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // listen on 0.0.0.0 so other devices on the LAN can reach the dev server
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
```

In `.github/workflows/ci.yml`, in the `frontend` job, add after `- run: npm run lint`:

```yaml
      - run: npm test
```

- [ ] **Step 2: Create the shared types**

Create `frontend/src/types/campus.ts`:

```ts
export type PlaceKind = 'building' | 'outdoor' | 'unplaced';

/** "Not sure / somewhere else": a valid choice on a report that is not drawn on the model. */
export const UNPLACED_CODE = 'OTHER';

export interface Area {
  id: string;
  name: string;
  /** Retired areas stay on old reports but can't be chosen for new ones. */
  active: boolean;
}

export interface Floor {
  /** -1 basement, 0 ground, 1 first... */
  level: number;
  label: string;
  departments: string;
  areas: Area[];
}

export interface Building {
  code: string;
  name: string;
  kind: PlaceKind;
  /** Lowest level first. Empty for outdoor places. */
  floors: Floor[];
}

/** Reports at one (building, floor, area). A null building is an old report nobody has placed. */
export interface HeatRow {
  buildingCode: string | null;
  floorLevel: number | null;
  areaId: string | null;
  total: number;
  lost: number;
  found: number;
}

/** What is selected in the campus explorer. A null floor level means "floor not recorded". */
export type PlaceSelection =
  | { kind: 'campus' }
  | { kind: 'building'; buildingCode: string }
  | { kind: 'floor'; buildingCode: string; floorLevel: number | null }
  | { kind: 'area'; buildingCode: string; floorLevel: number; areaId: string }
  | { kind: 'unplaced' };

/** Place conditions for a report query. `floorLevel: null` means "no floor recorded". */
export interface PlaceFilter {
  buildingCode?: string;
  floorLevel?: number | null;
  areaId?: string;
  /** Old reports with no building. */
  unplaced?: boolean;
}

/** The place fields of the report form. An empty buildingCode means nothing chosen yet. */
export interface PlaceValue {
  buildingCode: string;
  floorLevel: number | null;
  areaId: string | null;
}

export const EMPTY_PLACE: PlaceValue = { buildingCode: '', floorLevel: null, areaId: null };
```

- [ ] **Step 3: Write the failing tests**

Create `frontend/src/campus/heat.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { HeatRow } from '../types/campus';
import { HEAT_STOPS, NEUTRAL, buildHeatIndex, floorKey, heatColor, heatShare, scaleMax } from './heat';

const row = (buildingCode: string | null, floorLevel: number | null, areaId: string | null, lost: number, found: number): HeatRow => ({
  buildingCode, floorLevel, areaId, total: lost + found, lost, found,
});

describe('buildHeatIndex', () => {
  const index = buildHeatIndex([
    row('A2', 1, 'library', 2, 1),
    row('A2', 1, null, 0, 1),
    row('A2', 3, null, 1, 0),
    row('CANTEEN', null, null, 0, 2),
    row('LAWN', null, null, 1, 0),
    row('OTHER', null, null, 9, 0),
    row(null, null, null, 0, 4),
  ]);

  it('rolls rows up to floors and buildings', () => {
    expect(index.buildings.get('A2')).toEqual({ total: 5, lost: 3, found: 2 });
    expect(index.floors.get(floorKey('A2', 1))).toEqual({ total: 4, lost: 2, found: 2 });
    expect(index.floors.get(floorKey('A2', 3))).toEqual({ total: 1, lost: 1, found: 0 });
    expect(index.areas.get('library')).toEqual({ total: 3, lost: 2, found: 1 });
  });

  it('keeps reports with no floor apart from real floors', () => {
    expect(index.floors.get(floorKey('CANTEEN', null))).toEqual({ total: 2, lost: 0, found: 2 });
    expect(index.floors.has(floorKey('CANTEEN', 0))).toBe(false);
  });

  it('counts unplaced old reports separately', () => {
    expect(index.unplaced).toEqual({ total: 4, lost: 0, found: 4 });
    expect(index.buildings.has('null')).toBe(false);
  });

  it('leaves "not sure" out of the colour scale', () => {
    expect(index.buildings.get('OTHER')!.total).toBe(9);
    expect(index.maxBuilding).toBe(5);
    expect(index.maxFloor).toBe(4);
  });

  it('copes with no rows and with broken rows', () => {
    const empty = buildHeatIndex([]);
    expect(empty.maxBuilding).toBe(0);
    expect(empty.unplaced.total).toBe(0);
    const broken = buildHeatIndex([row('A1', 0, null, 0, 0), { ...row('A1', 1, null, 1, 0), total: Number.NaN }]);
    expect(broken.buildings.size).toBe(0);
  });
});

describe('heat colours', () => {
  it('is neutral when there is nothing to show', () => {
    expect(heatColor(0, 10)).toBe(NEUTRAL.light);
    expect(heatColor(0, 0, 'dark')).toBe(NEUTRAL.dark);
    expect(heatColor(Number.NaN, Number.NaN)).toBe(NEUTRAL.light);
  });

  it('never returns a broken colour', () => {
    for (const [count, max] of [[1, 0], [3, 1], [100, 2], [1, Number.NaN], [7, 7]]) {
      expect(heatColor(count, max)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('does not make a lone report look like an emergency', () => {
    expect(scaleMax(1)).toBe(4);
    expect(heatShare(1, 1)).toBe(0.25);
    expect(heatColor(1, 1)).not.toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
  });

  it('gets hotter as counts rise, up to the last stop', () => {
    expect(heatShare(2, 10)).toBeLessThan(heatShare(6, 10));
    expect(heatShare(50, 10)).toBe(1);
    expect(heatColor(10, 10)).toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
  });
});
```

Create `frontend/src/campus/selection.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { Building, PlaceValue } from '../types/campus';
import { buildHeatIndex } from './heat';
import {
  areaOptions,
  buildingOfLabel,
  placeForSave,
  reportCount,
  resolveAreaId,
  samePlace,
  selectedBuildingCode,
  selectionTitle,
  selectionToFilter,
  selectionTotals,
} from './selection';

const buildings: Building[] = [
  {
    code: 'A2', name: 'A2 building', kind: 'building',
    floors: [
      { level: 0, label: 'Ground floor', departments: 'E&TC', areas: [] },
      {
        level: 1, label: '1st floor', departments: 'Library, Reading hall',
        areas: [
          { id: 'lib', name: 'Library', active: true },
          { id: 'old', name: 'Old store room', active: false },
        ],
      },
    ],
  },
  { code: 'LAWN', name: 'Lawn', kind: 'outdoor', floors: [] },
];

describe('selection', () => {
  it('turns a selection into report filters', () => {
    expect(selectionToFilter({ kind: 'campus' })).toBeNull();
    expect(selectionToFilter({ kind: 'unplaced' })).toEqual({ unplaced: true });
    expect(selectionToFilter({ kind: 'building', buildingCode: 'A2' })).toEqual({ buildingCode: 'A2' });
    expect(selectionToFilter({ kind: 'floor', buildingCode: 'A2', floorLevel: 1 })).toEqual({ buildingCode: 'A2', floorLevel: 1 });
    expect(selectionToFilter({ kind: 'floor', buildingCode: 'CANTEEN', floorLevel: null })).toEqual({ buildingCode: 'CANTEEN', floorLevel: null });
    expect(selectionToFilter({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' })).toEqual({ buildingCode: 'A2', floorLevel: 1, areaId: 'lib' });
  });

  it('names a selection', () => {
    expect(selectionTitle({ kind: 'building', buildingCode: 'LAWN' }, buildings)).toBe('Lawn');
    expect(selectionTitle({ kind: 'floor', buildingCode: 'A2', floorLevel: 1 }, buildings)).toBe('A2 building · 1st floor');
    expect(selectionTitle({ kind: 'floor', buildingCode: 'A2', floorLevel: null }, buildings)).toBe('A2 building · Floor not recorded');
    expect(selectionTitle({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' }, buildings)).toBe('A2 building · 1st floor · Library');
    expect(selectionTitle({ kind: 'unplaced' }, buildings)).toBe('Not placed on the model');
    expect(selectionTitle({ kind: 'building', buildingCode: 'GONE' }, buildings)).toBe('GONE');
  });

  it('finds the totals for a selection, zero when there are none', () => {
    const index = buildHeatIndex([{ buildingCode: 'A2', floorLevel: 1, areaId: 'lib', total: 3, lost: 1, found: 2 }]);
    expect(selectionTotals({ kind: 'building', buildingCode: 'A2' }, index).total).toBe(3);
    expect(selectionTotals({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' }, index).found).toBe(2);
    expect(selectionTotals({ kind: 'floor', buildingCode: 'A2', floorLevel: 0 }, index)).toEqual({ total: 0, lost: 0, found: 0 });
    expect(selectionTotals({ kind: 'unplaced' }, index).total).toBe(0);
  });

  it('knows which building is open', () => {
    expect(selectedBuildingCode({ kind: 'campus' })).toBeNull();
    expect(selectedBuildingCode({ kind: 'unplaced' })).toBeNull();
    expect(selectedBuildingCode({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' })).toBe('A2');
  });
});

describe('report form helpers', () => {
  const library: PlaceValue = { buildingCode: 'A2', floorLevel: 1, areaId: 'lib' };

  it('sends a place for a new report, and for an edited place', () => {
    expect(placeForSave(library)).toEqual(library);
    expect(placeForSave({ ...library, areaId: null }, library)).toEqual({ ...library, areaId: null });
  });

  it('sends nothing when an existing report keeps its place, including an old unplaced one', () => {
    expect(placeForSave({ ...library }, library)).toBeUndefined();
    const unplaced: PlaceValue = { buildingCode: '', floorLevel: null, areaId: null };
    expect(placeForSave({ ...unplaced }, unplaced)).toBeUndefined();
    expect(samePlace(library, { ...library, floorLevel: 0 })).toBe(false);
  });

  it('offers active areas, plus a retired one only if the report already has it', () => {
    const floor = buildings[0].floors[1];
    expect(areaOptions(floor, null).map((area) => area.id)).toEqual(['lib']);
    expect(areaOptions(floor, 'old').map((area) => area.id)).toEqual(['lib', 'old']);
    expect(areaOptions(undefined, null)).toEqual([]);
  });

  it('resolves an area name from the chat helper to its id', () => {
    expect(resolveAreaId(buildings, 'A2', 1, 'library')).toBe('lib');
    expect(resolveAreaId(buildings, 'A2', 1, 'Old store room')).toBeNull();
    expect(resolveAreaId(buildings, 'A2', 0, 'Library')).toBeNull();
    expect(resolveAreaId(buildings, 'A2', 1, undefined)).toBeNull();
  });

  it('formats counts and reads the building from a label', () => {
    expect(reportCount(1)).toBe('1 report');
    expect(reportCount(0)).toBe('0 reports');
    expect(buildingOfLabel('A2 building, 1st floor, Library')).toBe('A2 building');
    expect(buildingOfLabel('Hostel')).toBe('Hostel');
  });
});
```

Create `frontend/src/campus/geometry.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { LEVEL_HEIGHT, SHAPES, blockCorners, blocksOverlap, levelY, shapeFor } from './geometry';

const DRAWN = ['A1', 'A2', 'A3', 'F', 'CANTEEN', 'GH', 'BH', 'FABLAB', 'EDC', 'BASKETBALL', 'GROUND', 'LAWN', 'GATE'];

describe('campus geometry', () => {
  it('has a shape for every place on the model and none for "not sure"', () => {
    expect(SHAPES.map((shape) => shape.code).sort()).toEqual([...DRAWN].sort());
    expect(shapeFor('OTHER')).toBeUndefined();
    expect(shapeFor('A1')!.label).toBe('A1');
  });

  it('keeps every block a sensible size and on the campus', () => {
    for (const shape of SHAPES) {
      for (const block of shape.blocks) {
        expect(block.width).toBeGreaterThan(2);
        expect(block.depth).toBeGreaterThan(2);
        expect(Math.abs(block.x)).toBeLessThan(90);
        expect(Math.abs(block.z)).toBeLessThan(90);
      }
    }
  });

  it('has no two places overlapping', () => {
    const clashes: string[] = [];
    SHAPES.forEach((a, i) =>
      SHAPES.slice(i + 1).forEach((b) => {
        if (a.blocks.some((blockA) => b.blocks.some((blockB) => blocksOverlap(blockA, blockB)))) clashes.push(`${a.code}/${b.code}`);
      })
    );
    expect(clashes).toEqual([]);
  });

  it('detects an overlap when there is one', () => {
    const base = { x: 0, z: 0, width: 10, depth: 10, rotation: 0 };
    expect(blocksOverlap(base, { ...base, x: 5 })).toBe(true);
    expect(blocksOverlap(base, { ...base, x: 10 })).toBe(false);
    expect(blocksOverlap(base, { ...base, x: 11, rotation: Math.PI / 4 })).toBe(true);
    expect(blocksOverlap(base, { ...base, x: 13, rotation: Math.PI / 4 })).toBe(false);
  });

  it('turns A1 and A3 so their east ends sit further north', () => {
    for (const code of ['A1', 'A3']) {
      const corners = blockCorners(shapeFor(code)!.blocks[0]);
      const east = corners.filter(([x]) => x > shapeFor(code)!.blocks[0].x);
      const west = corners.filter(([x]) => x < shapeFor(code)!.blocks[0].x);
      const meanZ = (points: [number, number][]) => points.reduce((sum, [, z]) => sum + z, 0) / points.length;
      expect(meanZ(east)).toBeLessThan(meanZ(west));
    }
  });

  it('stacks levels from the lowest one shown', () => {
    expect(levelY(0, 0, 0)).toBe(LEVEL_HEIGHT / 2);
    expect(levelY(1, 0, 0.5)).toBe(LEVEL_HEIGHT + 0.5 + LEVEL_HEIGHT / 2);
    expect(levelY(-1, -1, 3)).toBe(LEVEL_HEIGHT / 2);
    expect(levelY(0, -1, 3)).toBe(LEVEL_HEIGHT + 3 + LEVEL_HEIGHT / 2);
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run, in `frontend/`: `npm test`
Expected: three test files FAIL to load, because `./heat`, `./selection` and `./geometry` do not exist.

- [ ] **Step 5: Implement the heat module**

Create `frontend/src/campus/heat.ts`:

```ts
import { UNPLACED_CODE, type HeatRow } from '../types/campus';

export interface HeatTotals {
  total: number;
  lost: number;
  found: number;
}

export interface HeatIndex {
  buildings: Map<string, HeatTotals>;
  /** Keyed by floorKey(). A null level collects reports with no floor recorded. */
  floors: Map<string, HeatTotals>;
  /** Keyed by area id. */
  areas: Map<string, HeatTotals>;
  /** Old reports with no building. */
  unplaced: HeatTotals;
  /** Highest building / floor totals among places drawn on the model. */
  maxBuilding: number;
  maxFloor: number;
}

export const NO_REPORTS: HeatTotals = { total: 0, lost: 0, found: 0 };

export const floorKey = (buildingCode: string, level: number | null) => `${buildingCode}:${level ?? 'none'}`;

const bump = (map: Map<string, HeatTotals>, key: string, row: HeatRow) => {
  const totals = map.get(key) ?? { total: 0, lost: 0, found: 0 };
  totals.total += row.total;
  totals.lost += row.lost;
  totals.found += row.found;
  map.set(key, totals);
};

/** Rolls (building, floor, area) rows up into per-building, per-floor and per-area totals. */
export const buildHeatIndex = (rows: HeatRow[]): HeatIndex => {
  const index: HeatIndex = {
    buildings: new Map(),
    floors: new Map(),
    areas: new Map(),
    unplaced: { total: 0, lost: 0, found: 0 },
    maxBuilding: 0,
    maxFloor: 0,
  };
  for (const row of rows) {
    // Skips empty rows, and NaN totals from a malformed response.
    if (!(row.total > 0)) continue;
    if (row.buildingCode === null) {
      index.unplaced.total += row.total;
      index.unplaced.lost += row.lost;
      index.unplaced.found += row.found;
      continue;
    }
    bump(index.buildings, row.buildingCode, row);
    bump(index.floors, floorKey(row.buildingCode, row.floorLevel), row);
    if (row.areaId) bump(index.areas, row.areaId, row);
  }
  for (const [code, totals] of index.buildings) {
    if (code !== UNPLACED_CODE) index.maxBuilding = Math.max(index.maxBuilding, totals.total);
  }
  for (const [key, totals] of index.floors) {
    if (!key.startsWith(`${UNPLACED_CODE}:`)) index.maxFloor = Math.max(index.maxFloor, totals.total);
  }
  return index;
};

/** A lone report should not look like an emergency: the scale never tops out below this. */
const MIN_SCALE_MAX = 4;

export const scaleMax = (max: number) => Math.max(MIN_SCALE_MAX, Number.isFinite(max) ? max : 0);

/** 0 for no reports, up to 1 at the top of the scale. */
export const heatShare = (count: number, max: number) => (count > 0 ? Math.min(1, count / scaleMax(max)) : 0);

/** Cool to hot. One sequential ramp, used in both themes. */
export const HEAT_STOPS = ['#f2d27a', '#eb9a45', '#d95f3a', '#a8242c'] as const;
export const NEUTRAL = { light: '#d5dbd2', dark: '#3a4a40' } as const;

const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);

const mix = (from: string, to: string, amount: number) =>
  `#${[0, 1, 2]
    .map((index) =>
      Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * amount)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

/** The colour for a place with `count` reports when the busiest place has `max`. */
export const heatColor = (count: number, max: number, theme: 'light' | 'dark' = 'light'): string => {
  const share = heatShare(count, max);
  if (share === 0) return NEUTRAL[theme];
  const position = share * (HEAT_STOPS.length - 1);
  const lower = Math.min(Math.floor(position), HEAT_STOPS.length - 2);
  return mix(HEAT_STOPS[lower], HEAT_STOPS[lower + 1], position - lower);
};
```

- [ ] **Step 6: Implement the selection module**

Create `frontend/src/campus/selection.ts`:

```ts
import type { Area, Building, Floor, PlaceFilter, PlaceSelection, PlaceValue } from '../types/campus';
import { NO_REPORTS, floorKey, type HeatIndex, type HeatTotals } from './heat';

export const reportCount = (count: number) => `${count} ${count === 1 ? 'report' : 'reports'}`;

/** The building a selection is inside, or null for the whole campus / unplaced reports. */
export const selectedBuildingCode = (selection: PlaceSelection): string | null =>
  selection.kind === 'campus' || selection.kind === 'unplaced' ? null : selection.buildingCode;

/** The report filters for a selection. Null for the whole campus (nothing to list). */
export const selectionToFilter = (selection: PlaceSelection): PlaceFilter | null => {
  switch (selection.kind) {
    case 'campus':
      return null;
    case 'unplaced':
      return { unplaced: true };
    case 'building':
      return { buildingCode: selection.buildingCode };
    case 'floor':
      return { buildingCode: selection.buildingCode, floorLevel: selection.floorLevel };
    case 'area':
      return { buildingCode: selection.buildingCode, floorLevel: selection.floorLevel, areaId: selection.areaId };
  }
};

export const selectionTotals = (selection: PlaceSelection, index: HeatIndex): HeatTotals => {
  switch (selection.kind) {
    case 'campus':
      return NO_REPORTS;
    case 'unplaced':
      return index.unplaced;
    case 'building':
      return index.buildings.get(selection.buildingCode) ?? NO_REPORTS;
    case 'floor':
      return index.floors.get(floorKey(selection.buildingCode, selection.floorLevel)) ?? NO_REPORTS;
    case 'area':
      return index.areas.get(selection.areaId) ?? NO_REPORTS;
  }
};

/** "A2 building · 1st floor · Library". Falls back to codes if the structure doesn't know the place. */
export const selectionTitle = (selection: PlaceSelection, buildings: Building[]): string => {
  if (selection.kind === 'campus') return 'Campus';
  if (selection.kind === 'unplaced') return 'Not placed on the model';
  const building = buildings.find((candidate) => candidate.code === selection.buildingCode);
  const parts = [building?.name ?? selection.buildingCode];
  if (selection.kind === 'floor' || selection.kind === 'area') {
    const floor = building?.floors.find((candidate) => candidate.level === selection.floorLevel);
    parts.push(selection.floorLevel === null ? 'Floor not recorded' : floor?.label ?? `Level ${selection.floorLevel}`);
    if (selection.kind === 'area') parts.push(floor?.areas.find((area) => area.id === selection.areaId)?.name ?? 'Area');
  }
  return parts.join(' · ');
};

export const samePlace = (a: PlaceValue, b: PlaceValue) =>
  a.buildingCode === b.buildingCode && a.floorLevel === b.floorLevel && a.areaId === b.areaId;

/**
 * What the report form sends. Undefined when an existing report's place was
 * left alone, so old reports that were never placed can still be edited.
 */
export const placeForSave = (current: PlaceValue, initial?: PlaceValue): PlaceValue | undefined =>
  initial && samePlace(current, initial) ? undefined : current;

/** Areas to offer on a floor: active ones, plus a retired one the report already has. */
export const areaOptions = (floor: Floor | undefined, currentAreaId: string | null): Area[] =>
  (floor?.areas ?? []).filter((area) => area.active || area.id === currentAreaId);

/** The id of an active area by name (the chat helper speaks in names). */
export const resolveAreaId = (buildings: Building[], buildingCode: string, level: number | null, name?: string): string | null => {
  if (!name || level === null) return null;
  const floor = buildings.find((building) => building.code === buildingCode)?.floors.find((candidate) => candidate.level === level);
  return floor?.areas.find((area) => area.active && area.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null;
};

/** The building part of a location label ("A2 building, 1st floor, Library" -> "A2 building"). */
export const buildingOfLabel = (label: string) => label.split(', ')[0];
```

- [ ] **Step 7: Implement the geometry module**

Create `frontend/src/campus/geometry.ts`:

```ts
/**
 * Where each campus place sits, in metres.
 *
 * Traced from Esri World Imagery at zoom 19 (tiles x 369695-369699,
 * y 234783-234787 stitched into one 1280 px image; 1 px = 0.283 m).
 * Numbers below are pixels in that image; they are accurate to about 3 m,
 * and trimmed so no two places overlap.
 *
 * Axes match three.js: x runs east, z runs south, y is up.
 */
const METRES_PER_PX = 0.283;
/** The pixel the model is centred on (the middle of the campus). */
const ORIGIN = { x: 590, y: 560 };

/** Height of one floor in the model, in metres. */
export const LEVEL_HEIGHT = 3.5;

/** One rectangular block. `rotation` is anticlockwise seen from above, in radians. */
export interface Block {
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
}

export interface PlaceShape {
  /** Matches campus.buildings.code. */
  code: string;
  /** Short name shown on the model. */
  label: string;
  blocks: Block[];
  /** Drawn as a flat slab, not floors (courts, lawn, gate). */
  flat?: boolean;
  /** Colour of a flat place with no reports. */
  base?: string;
}

/** An axis-aligned box from its pixel corners. */
const box = (x1: number, y1: number, x2: number, y2: number): Block => ({
  x: ((x1 + x2) / 2 - ORIGIN.x) * METRES_PER_PX,
  z: ((y1 + y2) / 2 - ORIGIN.y) * METRES_PER_PX,
  width: (x2 - x1) * METRES_PER_PX,
  depth: (y2 - y1) * METRES_PER_PX,
  rotation: 0,
});

/** A box from its pixel centre and size, turned so its east end sits `degrees` towards north. */
const turned = (cx: number, cy: number, width: number, depth: number, degrees: number): Block => ({
  x: (cx - ORIGIN.x) * METRES_PER_PX,
  z: (cy - ORIGIN.y) * METRES_PER_PX,
  width: width * METRES_PER_PX,
  depth: depth * METRES_PER_PX,
  rotation: (degrees * Math.PI) / 180,
});

export const SHAPES: PlaceShape[] = [
  { code: 'GH', label: "Girls' hostel", blocks: [box(462, 335, 582, 390), box(445, 390, 575, 440)] },
  { code: 'CANTEEN', label: 'Canteen', blocks: [box(585, 307, 677, 385)] },
  { code: 'BH', label: "Boys' hostel", blocks: [box(687, 287, 785, 387)] },
  { code: 'BASKETBALL', label: 'Court', blocks: [box(465, 447, 567, 500)], flat: true, base: '#c96a55' },
  { code: 'GROUND', label: 'Ground', blocks: [box(585, 390, 670, 485)], flat: true, base: '#b98f62' },
  { code: 'A3', label: 'A3', blocks: [turned(564, 571, 222, 70, 8)] },
  { code: 'A2', label: 'A2', blocks: [box(435, 624, 525, 695), box(482, 695, 530, 730)] },
  { code: 'FABLAB', label: 'Fab Lab', blocks: [box(382, 697, 475, 738)] },
  { code: 'A1', label: 'A1', blocks: [turned(464, 781, 245, 75, 8)] },
  { code: 'F', label: 'F', blocks: [box(755, 625, 840, 757)] },
  { code: 'EDC', label: 'EDC', blocks: [box(737, 412, 777, 472)] },
  { code: 'LAWN', label: 'Lawn', blocks: [box(540, 630, 670, 715)], flat: true, base: '#7fa66b' },
  { code: 'GATE', label: 'Gate', blocks: [box(783, 792, 807, 804)], flat: true, base: '#8a8f98' },
];

export const shapeFor = (code: string): PlaceShape | undefined => SHAPES.find((shape) => shape.code === code);

/** The four corners of a block as [x, z], going round. */
export const blockCorners = (block: Block): [number, number][] => {
  const cos = Math.cos(block.rotation);
  const sin = Math.sin(block.rotation);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([signX, signZ]) => {
    const localX = (signX * block.width) / 2;
    const localZ = (signZ * block.depth) / 2;
    // Rotation about the vertical axis, anticlockwise seen from above.
    return [block.x + localX * cos + localZ * sin, block.z - localX * sin + localZ * cos];
  });
};

const span = (corners: [number, number][], axisX: number, axisZ: number): [number, number] => {
  const dots = corners.map(([x, z]) => x * axisX + z * axisZ);
  return [Math.min(...dots), Math.max(...dots)];
};

/** True when two blocks cover some of the same ground (touching edges don't count). */
export const blocksOverlap = (a: Block, b: Block): boolean => {
  const cornersA = blockCorners(a);
  const cornersB = blockCorners(b);
  // Separating-axis test: two rectangles are apart if some edge direction separates them.
  for (const corners of [cornersA, cornersB]) {
    for (let edge = 0; edge < 2; edge += 1) {
      const [x1, z1] = corners[edge];
      const [x2, z2] = corners[edge + 1];
      const length = Math.hypot(x2 - x1, z2 - z1);
      const axisX = -(z2 - z1) / length;
      const axisZ = (x2 - x1) / length;
      const [minA, maxA] = span(cornersA, axisX, axisZ);
      const [minB, maxB] = span(cornersB, axisX, axisZ);
      if (maxA - minB <= 0.05 || maxB - minA <= 0.05) return false;
    }
  }
  return true;
};

/**
 * Height of the middle of a floor slab. `minLevel` is the lowest level being
 * drawn, which sits on the ground; `gap` is the space between floors.
 */
export const levelY = (level: number, minLevel: number, gap: number) =>
  (level - minLevel) * (LEVEL_HEIGHT + gap) + LEVEL_HEIGHT / 2;
```

- [ ] **Step 8: Run the tests, lint and build**

Run, in `frontend/`: `npm test`
Expected: 3 files, all tests PASS. If `has no two places overlapping` fails, the message lists the clashing pair (for example `A1/A2`); pull the named box back by a few pixels in `SHAPES` and update the footprint table in the spec to match.

Run, in `frontend/`: `npm run lint` then `npm run build`
Expected: both succeed.

- [ ] **Step 9: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/vite.config.ts frontend/src/types/campus.ts frontend/src/campus .github/workflows/ci.yml
git commit -m "Add campus heat, selection and geometry logic with tests"
```

---

### Task 6: Campus API and report place fields

**Files:**
- Create: `frontend/src/campus/structure.ts`, `frontend/src/campus/structure.test.ts`
- Create: `frontend/src/api/campus.ts`, `frontend/src/hooks/useCampusStructure.ts`
- Modify: `frontend/src/types/item.ts`, `frontend/src/api/supabase.ts`, `frontend/src/api/items.ts`

**Interfaces:**
- Consumes: tables and `campus_heat` from Tasks 1-3; types from Task 5.
- Produces, from `api/campus.ts`: `HeatParams { type?: 'LOST' | 'FOUND' | ''; status?: ItemStatus | 'ALL'; days?: number }`, `getCampusStructureRequest(fresh?: boolean): Promise<Building[]>`, `getCampusHeatRequest(params?: HeatParams): Promise<HeatRow[]>`, `addAreaRequest(buildingCode, level, name): Promise<void>`, `renameAreaRequest(id, name): Promise<void>`, `setAreaActiveRequest(id, active): Promise<void>`.
- Produces, from `hooks/useCampusStructure.ts`: `useCampusStructure(): { buildings: Building[]; loading: boolean; error: string; reload: () => Promise<void> }`.
- Produces: `Item.buildingCode?: string`, `Item.floorLevel?: number`, `Item.areaId?: string`; `ItemFilters` gains `buildingCode`, `floorLevel`, `areaId`, `unplaced` (from `PlaceFilter`) and `createdSince?: string` (ISO timestamp).

- [ ] **Step 1: Write the failing test**

Create `frontend/src/campus/structure.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { assembleStructure, toHeatRow } from './structure';

describe('assembleStructure', () => {
  const buildings = assembleStructure(
    [
      { code: 'LAWN', name: 'Lawn', kind: 'outdoor', sort: 120 },
      { code: 'A2', name: 'A2 building', kind: 'building', sort: 20 },
    ],
    [
      { building_code: 'A2', level: 1, label: '1st floor', departments: 'Library, Reading hall' },
      { building_code: 'A2', level: 0, label: 'Ground floor', departments: 'E&TC' },
    ],
    [
      { id: 'b', building_code: 'A2', level: 1, name: 'Reading hall', active: true },
      { id: 'a', building_code: 'A2', level: 1, name: 'Library', active: true },
      { id: 'c', building_code: 'A2', level: 0, name: 'Corridor', active: false },
    ]
  );

  it('orders buildings by sort and floors from the lowest level', () => {
    expect(buildings.map((building) => building.code)).toEqual(['A2', 'LAWN']);
    expect(buildings[0].floors.map((floor) => floor.level)).toEqual([0, 1]);
    expect(buildings[1].floors).toEqual([]);
  });

  it('puts each area on its floor, by name', () => {
    expect(buildings[0].floors[1].areas).toEqual([
      { id: 'a', name: 'Library', active: true },
      { id: 'b', name: 'Reading hall', active: true },
    ]);
    expect(buildings[0].floors[0].areas).toEqual([{ id: 'c', name: 'Corridor', active: false }]);
  });
});

describe('toHeatRow', () => {
  it('converts database counts, which may arrive as strings', () => {
    expect(toHeatRow({ building_code: 'A2', floor_level: 1, area_id: null, total: '3', lost: '1', found: '2' })).toEqual({
      buildingCode: 'A2', floorLevel: 1, areaId: null, total: 3, lost: 1, found: 2,
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run, in `frontend/`: `npm test`
Expected: `structure.test.ts` FAILS to load, because `./structure` does not exist.

- [ ] **Step 3: Implement the row mapping**

Create `frontend/src/campus/structure.ts`:

```ts
import type { Building, HeatRow, PlaceKind } from '../types/campus';

// Rows as stored (snake_case).
export interface BuildingRow {
  code: string;
  name: string;
  kind: PlaceKind;
  sort: number;
}

export interface FloorRow {
  building_code: string;
  level: number;
  label: string;
  departments: string;
}

export interface AreaRow {
  id: string;
  building_code: string;
  level: number;
  name: string;
  active: boolean;
}

export interface HeatDbRow {
  building_code: string | null;
  floor_level: number | null;
  area_id: string | null;
  total: number | string;
  lost: number | string;
  found: number | string;
}

/** Nests floors under buildings and areas under floors. */
export const assembleStructure = (buildings: BuildingRow[], floors: FloorRow[], areas: AreaRow[]): Building[] =>
  [...buildings]
    .sort((a, b) => a.sort - b.sort)
    .map((building) => ({
      code: building.code,
      name: building.name,
      kind: building.kind,
      floors: floors
        .filter((floor) => floor.building_code === building.code)
        .sort((a, b) => a.level - b.level)
        .map((floor) => ({
          level: floor.level,
          label: floor.label,
          departments: floor.departments,
          areas: areas
            .filter((area) => area.building_code === building.code && area.level === floor.level)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(({ id, name, active }) => ({ id, name, active })),
        })),
    }));

export const toHeatRow = (row: HeatDbRow): HeatRow => ({
  buildingCode: row.building_code,
  floorLevel: row.floor_level,
  areaId: row.area_id,
  total: Number(row.total),
  lost: Number(row.lost),
  found: Number(row.found),
});
```

Run, in `frontend/`: `npm test`
Expected: all tests PASS.

- [ ] **Step 4: Add the API module and hook**

Create `frontend/src/api/campus.ts`:

```ts
import { ApiError, check, supabase } from './supabase';
import { assembleStructure, toHeatRow, type AreaRow, type BuildingRow, type FloorRow, type HeatDbRow } from '../campus/structure';
import type { Building, HeatRow } from '../types/campus';
import type { ItemStatus } from '../types/item';

let structure: Promise<Building[]> | null = null;

/** Buildings, floors and areas. Fetched once per page load; pass `fresh` after editing areas. */
export const getCampusStructureRequest = (fresh = false): Promise<Building[]> => {
  if (!structure || fresh) {
    structure = Promise.all([
      supabase.from('buildings').select('code, name, kind, sort'),
      supabase.from('floors').select('building_code, level, label, departments'),
      supabase.from('areas').select('id, building_code, level, name, active'),
    ])
      .then(([buildings, floors, areas]) =>
        assembleStructure(check(buildings) as BuildingRow[], check(floors) as FloorRow[], check(areas) as AreaRow[])
      )
      .catch((error: unknown) => {
        structure = null; // let the next call try again
        throw error;
      });
  }
  return structure;
};

export interface HeatParams {
  type?: 'LOST' | 'FOUND' | '';
  /** 'ALL' includes closed reports. Defaults to OPEN. */
  status?: ItemStatus | 'ALL';
  /** Only reports created in the last N days. 0 or undefined means all time. */
  days?: number;
}

/** Report counts per (building, floor, area), for the campus model. */
export const getCampusHeatRequest = async (params: HeatParams = {}): Promise<HeatRow[]> => {
  const rows = check(
    await supabase.rpc('campus_heat', {
      report_type: params.type || null,
      status_filter: params.status ?? 'OPEN',
      days: params.days || null,
    })
  ) as HeatDbRow[];
  return rows.map(toHeatRow);
};

type WriteResult = { data: unknown; error: { message: string; code?: string } | null };

const areaWrite = (result: WriteResult) => {
  if (result.error?.code === '23505') throw new ApiError('That area already exists on this floor');
  check(result);
};

// Guards only (enforced by the database).
export const addAreaRequest = async (buildingCode: string, level: number, name: string): Promise<void> =>
  areaWrite(await supabase.from('areas').insert({ building_code: buildingCode, level, name }));

export const renameAreaRequest = async (id: string, name: string): Promise<void> =>
  areaWrite(await supabase.from('areas').update({ name }).eq('id', id));

export const setAreaActiveRequest = async (id: string, active: boolean): Promise<void> =>
  areaWrite(await supabase.from('areas').update({ active }).eq('id', id));
```

Create `frontend/src/hooks/useCampusStructure.ts`:

```ts
import { useCallback, useEffect, useState } from 'react';
import { getCampusStructureRequest } from '../api/campus';
import type { Building } from '../types/campus';
import { getErrorMessage } from '../utils/getErrorMessage';

/** The campus buildings, floors and areas, with loading and error state. */
export const useCampusStructure = () => {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (fresh: boolean) => {
    setLoading(true);
    setError('');
    try {
      setBuildings(await getCampusStructureRequest(fresh));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the campus layout'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);
  return { buildings, loading, error, reload };
};
```

- [ ] **Step 5: Add the place fields to reports (additive)**

In `frontend/src/types/item.ts`, add an import as the second line:

```ts
import type { PlaceFilter } from './campus';
```

In the `Item` interface, add after `location: CampusLocation;`:

```ts
  /** Where on the campus model. Missing on old reports nobody has placed. */
  buildingCode?: string;
  floorLevel?: number;
  areaId?: string;
```

Replace the `ItemFilters` interface with:

```ts
export interface ItemFilters extends PlaceFilter {
  search?: string;
  type?: ItemType | '';
  category?: ItemCategory | '';
  location?: CampusLocation | '';
  status?: ItemStatus | '';
  fromDate?: string;
  toDate?: string;
  /** Only reports created at or after this ISO timestamp. */
  createdSince?: string;
}
```

In `frontend/src/api/supabase.ts`, add to the `ItemRow` interface after `location: Item['location'];`:

```ts
  building_code?: string | null;
  floor_level?: number | null;
  area_id?: string | null;
```

and in `toItem`, add after `location: row.location,`:

```ts
    buildingCode: row.building_code ?? undefined,
    floorLevel: row.floor_level ?? undefined,
    areaId: row.area_id ?? undefined,
```

In `frontend/src/api/items.ts`, in `getItemsPageRequest`, add after the line `if (filters.location) query = query.eq('location', filters.location);`:

```ts
  if (filters.unplaced) query = query.is('building_code', null);
  if (filters.buildingCode) query = query.eq('building_code', filters.buildingCode);
  if (filters.floorLevel === null) query = query.is('floor_level', null);
  else if (filters.floorLevel !== undefined) query = query.eq('floor_level', filters.floorLevel);
  if (filters.areaId) query = query.eq('area_id', filters.areaId);
  if (filters.createdSince) query = query.gte('created_at', filters.createdSince);
```

- [ ] **Step 6: Run the checks**

Run, in `frontend/`: `npm test`, then `npm run lint`, then `npm run build`
Expected: all succeed.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/campus/structure.ts frontend/src/campus/structure.test.ts frontend/src/api/campus.ts frontend/src/hooks/useCampusStructure.ts frontend/src/types/item.ts frontend/src/api/supabase.ts frontend/src/api/items.ts
git commit -m "Add the campus API and place filters for reports"
```

---

### Task 7: Campus explorer (list and report panel) on the Browse page

**Files:**
- Create: `frontend/src/components/campus/CampusList.tsx`, `PlacePanel.tsx`, `HeatLegend.tsx`, `CampusExplorer.tsx`
- Modify: `frontend/src/pages/Browse.tsx`
- Modify: `e2e/tests/map-assistant.spec.ts` (the first test)

**Interfaces:**
- Consumes: `useCampusStructure`, `getCampusHeatRequest`, `HeatParams` (Task 6); `buildHeatIndex`, `heatColor`, `selection*` helpers (Task 5); existing `getItemsPageRequest`, `ItemCard`, `StatusBadge`, `Button`, `useTheme`.
- Produces: `<CampusExplorer mode="public" | "guard" heat={HeatParams} caption?={string} />` as the default export of `components/campus/CampusExplorer.tsx`. Accessible names the browser tests rely on: a `navigation` named `Campus places`; buttons named `<place name>, <n> report(s)`; a `region` named `Reports at this place` whose heading is the selection title.

- [ ] **Step 1: Write the failing browser test**

In `e2e/tests/map-assistant.spec.ts`, replace the whole first test (`campus map shows where reports are and filters the list`) with:

```ts
test('campus map lists reports by building, floor and area', async ({ page }) => {
  await postFoundReport('Mapper', {
    title: 'Map test red umbrella',
    description: 'Red folding umbrella left near the library entrance',
    category: 'Accessories',
  });

  await page.goto('/browse');
  await page.getByRole('tab', { name: 'Campus map' }).click();
  const places = page.getByRole('navigation', { name: 'Campus places' });
  const panel = page.getByRole('region', { name: 'Reports at this place' });

  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await expect(panel.getByRole('heading', { name: 'A2 building' })).toBeVisible();
  await places.getByRole('button', { name: /^1st floor, \d+ reports?$/ }).click();
  await places.getByRole('button', { name: /^Library, \d+ reports?$/ }).click();

  await expect(panel.getByRole('heading', { name: 'A2 building · 1st floor · Library' })).toBeVisible();
  await expect(panel.getByText('Map test red umbrella').first()).toBeVisible();

  // A place with nothing reported says so.
  await places.getByRole('button', { name: /^Lawn, 0 reports$/ }).click();
  await expect(panel.getByText('No reports here for the current filters.')).toBeVisible();

  // The list filter uses buildings now.
  await page.getByRole('tab', { name: 'List' }).click();
  await page.getByLabel('Filter by building').selectOption('A2');
  // exact: "Clear filters" is also on the page once a filter is chosen.
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect(page.getByText('Map test red umbrella').first()).toBeVisible();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run, in `e2e/`: `npx playwright test tests/map-assistant.spec.ts -g "campus map lists"`
Expected: FAIL, because there is no navigation named `Campus places`.

- [ ] **Step 3: Create the list**

Create `frontend/src/components/campus/CampusList.tsx`:

```tsx
import { NO_REPORTS, floorKey, heatColor, type HeatIndex } from '../../campus/heat';
import { reportCount, selectedBuildingCode } from '../../campus/selection';
import { useTheme } from '../../hooks/useTheme';
import { UNPLACED_CODE, type Building, type PlaceSelection } from '../../types/campus';

interface CampusListProps {
  buildings: Building[];
  index: HeatIndex;
  selection: PlaceSelection;
  onSelect: (selection: PlaceSelection) => void;
}

interface RowProps {
  label: string;
  sub?: string;
  count: number;
  /** Heat swatch. Omitted for rows that are not on the model. */
  colour?: string;
  active: boolean;
  expanded?: boolean;
  onClick: () => void;
}

const Row = ({ label, sub, count, colour, active, expanded, onClick }: RowProps) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`${label}, ${reportCount(count)}`}
    aria-expanded={expanded}
    aria-current={active ? 'true' : undefined}
    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
  >
    {colour && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: colour }} />}
    <span className="min-w-0">
      <span className="block truncate">{label}</span>
      {sub && <span className="block truncate text-xs opacity-70">{sub}</span>}
    </span>
    <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums">{count}</span>
  </button>
);

/**
 * Every campus place with its report count: building, then floor, then the
 * areas that have reports. The keyboard and screen-reader equivalent of the
 * 3D model, and what the browser tests drive.
 */
const CampusList = ({ buildings, index, selection, onSelect }: CampusListProps) => {
  const { theme } = useTheme();
  const openCode = selectedBuildingCode(selection);
  const drawn = buildings.filter((building) => building.kind !== 'unplaced');
  const notSure = index.buildings.get(UNPLACED_CODE) ?? NO_REPORTS;

  return (
    <nav aria-label="Campus places" className="rounded-lg border border-slate-200 bg-white p-2">
      <ul className="space-y-1">
        {drawn.map((building) => {
          const totals = index.buildings.get(building.code) ?? NO_REPORTS;
          const open = openCode === building.code;
          const noFloor = index.floors.get(floorKey(building.code, null));
          const hasFloors = building.floors.length > 0;
          return (
            <li key={building.code}>
              <Row
                label={building.name}
                count={totals.total}
                colour={heatColor(totals.total, index.maxBuilding, theme)}
                active={open && selection.kind === 'building'}
                expanded={hasFloors ? open : undefined}
                onClick={() =>
                  onSelect(open && selection.kind === 'building' ? { kind: 'campus' } : { kind: 'building', buildingCode: building.code })
                }
              />
              {open && hasFloors && (
                <ul className="ml-4 mt-1 space-y-1 border-l border-slate-200 pl-2">
                  {[...building.floors].reverse().map((floor) => {
                    const floorTotals = index.floors.get(floorKey(building.code, floor.level)) ?? NO_REPORTS;
                    const floorOpen = (selection.kind === 'floor' || selection.kind === 'area') && selection.floorLevel === floor.level;
                    const busyAreas = floor.areas.filter((area) => index.areas.has(area.id));
                    return (
                      <li key={floor.level}>
                        <Row
                          label={floor.label}
                          sub={floor.departments || undefined}
                          count={floorTotals.total}
                          colour={heatColor(floorTotals.total, index.maxFloor, theme)}
                          active={floorOpen && selection.kind === 'floor'}
                          expanded={busyAreas.length > 0 ? floorOpen : undefined}
                          onClick={() => onSelect({ kind: 'floor', buildingCode: building.code, floorLevel: floor.level })}
                        />
                        {floorOpen && busyAreas.length > 0 && (
                          <ul className="ml-4 mt-1 space-y-1 border-l border-slate-200 pl-2">
                            {busyAreas.map((area) => (
                              <li key={area.id}>
                                <Row
                                  label={area.name}
                                  count={index.areas.get(area.id)!.total}
                                  active={selection.kind === 'area' && selection.areaId === area.id}
                                  onClick={() => onSelect({ kind: 'area', buildingCode: building.code, floorLevel: floor.level, areaId: area.id })}
                                />
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                  {noFloor && (
                    <li>
                      <Row
                        label="Floor not recorded"
                        sub="Reports from before floors were recorded"
                        count={noFloor.total}
                        active={selection.kind === 'floor' && selection.floorLevel === null}
                        onClick={() => onSelect({ kind: 'floor', buildingCode: building.code, floorLevel: null })}
                      />
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {(notSure.total > 0 || index.unplaced.total > 0) && (
        <div className="mt-2 border-t border-slate-200 pt-2">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Not on the model</p>
          <ul className="space-y-1">
            {notSure.total > 0 && (
              <li>
                <Row
                  label="Not sure / somewhere else"
                  count={notSure.total}
                  active={selection.kind === 'building' && selection.buildingCode === UNPLACED_CODE}
                  onClick={() => onSelect({ kind: 'building', buildingCode: UNPLACED_CODE })}
                />
              </li>
            )}
            {index.unplaced.total > 0 && (
              <li>
                <Row
                  label="Old reports not placed yet"
                  count={index.unplaced.total}
                  active={selection.kind === 'unplaced'}
                  onClick={() => onSelect({ kind: 'unplaced' })}
                />
              </li>
            )}
          </ul>
        </div>
      )}
    </nav>
  );
};

export default CampusList;
```

- [ ] **Step 4: Create the report panel**

Create `frontend/src/components/campus/PlacePanel.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getItemsPageRequest } from '../../api/items';
import type { HeatIndex } from '../../campus/heat';
import { reportCount, selectionTitle, selectionToFilter, selectionTotals } from '../../campus/selection';
import type { Building, PlaceSelection } from '../../types/campus';
import type { Item, ItemFilters } from '../../types/item';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import ItemCard from '../items/ItemCard';
import StatusBadge from '../items/StatusBadge';

interface PlacePanelProps {
  mode: 'public' | 'guard';
  selection: PlaceSelection;
  buildings: Building[];
  index: HeatIndex;
  /** The filters the heat was loaded with, so this list agrees with the colours. */
  filters: Pick<ItemFilters, 'type' | 'status' | 'createdSince'>;
}

const PAGE_SIZE = 12;

/** The reports at the selected place. Renders nothing while the whole campus is selected. */
const PlacePanel = ({ mode, selection, buildings, index, filters }: PlacePanelProps) => {
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const place = selectionToFilter(selection);
  // One string that changes whenever the query does.
  const queryKey = JSON.stringify([place, filters.type, filters.status, filters.createdSince]);

  useEffect(() => {
    if (!place) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    getItemsPageRequest({ ...place, ...filters }, 1, PAGE_SIZE)
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setPage(1);
        setTotalPages(result.totalPages);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Could not load the reports here'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `place` and `filters` are covered by queryKey.
  }, [queryKey, attempt]);

  if (!place) return null;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await getItemsPageRequest({ ...place, ...filters }, page + 1, PAGE_SIZE);
      setItems((current) => [...current, ...result.items]);
      setPage(result.page);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load more reports'));
    } finally {
      setLoadingMore(false);
    }
  };

  const totals = selectionTotals(selection, index);

  return (
    <section aria-label="Reports at this place" className="mt-5 rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-950">{selectionTitle(selection, buildings)}</h3>
        <p className="text-sm text-slate-500">
          {reportCount(totals.total)} · {totals.lost} lost · {totals.found} found
        </p>
      </div>

      {error ? (
        <div className="app-error mt-4 flex flex-wrap items-center justify-between gap-3" role="alert">
          <span>{error}</span>
          <Button variant="secondary" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>
        </div>
      ) : loading ? (
        <div className="mt-4 h-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading reports" />
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No reports here for the current filters.</p>
      ) : mode === 'public' ? (
        <div className="item-grid mt-4">
          {items.map((item) => <ItemCard key={item._id} item={item} />)}
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <Link to={`/items/${item._id}`} className="font-semibold text-slate-950 hover:underline">{item.title}</Link>
              <span className="text-slate-500">{item.category} · {item.location}</span>
              <span className="ml-auto flex gap-2">
                <StatusBadge type={item.type} />
                <StatusBadge status={item.status} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {!error && !loading && page < totalPages && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>Load more</Button>
        </div>
      )}
    </section>
  );
};

export default PlacePanel;
```

- [ ] **Step 5: Create the legend and the explorer**

Create `frontend/src/components/campus/HeatLegend.tsx`:

```tsx
import { HEAT_STOPS, NEUTRAL, scaleMax } from '../../campus/heat';
import { useTheme } from '../../hooks/useTheme';

/** What the colours mean: neutral for none, then cool to hot up to `max` reports. */
const HeatLegend = ({ max }: { max: number }) => {
  const { theme } = useTheme();
  const top = scaleMax(max);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="sr-only">Colour scale: grey for no reports, yellow to red for 1 to {top} reports.</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-4 rounded-sm ring-1 ring-black/10" style={{ background: NEUTRAL[theme] }} />
        0
        <span className="h-2.5 w-24 rounded-sm ring-1 ring-black/10" style={{ background: `linear-gradient(to right, ${HEAT_STOPS.join(', ')})` }} />
        {top} reports
      </span>
    </span>
  );
};

export default HeatLegend;
```

Create `frontend/src/components/campus/CampusExplorer.tsx`:

```tsx
import { useEffect, useMemo, useState } from 'react';
import { getCampusHeatRequest, type HeatParams } from '../../api/campus';
import { buildHeatIndex } from '../../campus/heat';
import { reportCount } from '../../campus/selection';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import type { HeatRow, PlaceSelection } from '../../types/campus';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import CampusList from './CampusList';
import HeatLegend from './HeatLegend';
import PlacePanel from './PlacePanel';

interface CampusExplorerProps {
  /** public: item cards. guard: compact rows with status. */
  mode: 'public' | 'guard';
  /** Which reports to count. The reports listed for a place use the same filters. */
  heat: HeatParams;
  caption?: string;
}

/** The campus by report count: pick a building, a floor, an area, and see the reports there. */
const CampusExplorer = ({ mode, heat, caption }: CampusExplorerProps) => {
  const { buildings, loading: structureLoading, error: structureError, reload } = useCampusStructure();
  const [rows, setRows] = useState<HeatRow[]>([]);
  const [heatError, setHeatError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<PlaceSelection>({ kind: 'campus' });
  const { type, status, days } = heat;

  useEffect(() => {
    let cancelled = false;
    setHeatError('');
    getCampusHeatRequest({ type, status, days })
      .then((next) => {
        if (!cancelled) setRows(next);
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setHeatError(getErrorMessage(err, 'Could not load the campus report counts'));
      });
    return () => {
      cancelled = true;
    };
  }, [type, status, days, attempt]);

  const index = useMemo(() => buildHeatIndex(rows), [rows]);
  const filters = useMemo(
    () => ({
      type: type || ('' as const),
      status: status && status !== 'ALL' ? status : ('' as const),
      createdSince: days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined,
    }),
    [type, status, days]
  );

  const error = structureError || heatError;
  if (error) {
    return (
      <div className="app-error flex flex-wrap items-center justify-between gap-3" role="alert">
        <span>{error}</span>
        <Button
          variant="secondary"
          onClick={() => {
            if (structureError) void reload();
            setAttempt((count) => count + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (structureLoading) {
    return <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" aria-label="Loading the campus" />;
  }

  return (
    <div>
      <CampusList buildings={buildings} index={index} selection={selection} onSelect={setSelection} />
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {caption && <span>{caption}</span>}
        <HeatLegend max={index.maxBuilding} />
        {index.unplaced.total > 0 && <span>{reportCount(index.unplaced.total)} from before the campus model are not placed yet.</span>}
      </p>
      <PlacePanel mode={mode} selection={selection} buildings={buildings} index={index} filters={filters} />
    </div>
  );
};

export default CampusExplorer;
```

- [ ] **Step 6: Use the explorer on the Browse page**

In `frontend/src/pages/Browse.tsx`:

Replace the import block (lines 1-19) with:

```tsx
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getItemsPageRequest } from '../api/items';
import CampusExplorer from '../components/campus/CampusExplorer';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon from '../components/common/Icon';
import ItemCard from '../components/items/ItemCard';
import { useCampusStructure } from '../hooks/useCampusStructure';
import {
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  ITEM_TYPES,
  type Item,
  type ItemFilters,
} from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';
```

Replace the line `const [mapRows, setMapRows] = useState<LocationCount[]>([]);` with:

```tsx
  const { buildings } = useCampusStructure();
```

Delete the map effect (the comment `// The map shows where open reports cluster...` and the `useEffect` under it) and delete the whole `showLocation` function.

Replace the location `<select>` (the one with `aria-label="Filter by location"`) with:

```tsx
          <select value={filters.buildingCode || ''} onChange={(event) => updateFilter('buildingCode', event.target.value)} aria-label="Filter by building">
            <option value="">Everywhere</option>
            {buildings.map((building) => <option key={building.code} value={building.code}>{building.name}</option>)}
          </select>
```

Replace the `<CampusHeatMap ... />` element (inside `{view === 'map' ? (`) with:

```tsx
          <CampusExplorer
            mode="public"
            heat={{ type: appliedFilters.type || '', status: 'OPEN' }}
            caption={`Open ${appliedFilters.type === 'LOST' ? 'lost ' : appliedFilters.type === 'FOUND' ? 'found ' : ''}reports on campus. Pick a building, then a floor.`}
          />
```

- [ ] **Step 7: Run the checks**

Run, in `frontend/`: `npm run lint` then `npm run build`
Expected: both succeed. (`CampusHeatMap.tsx` is now unused by Browse but still used by `Insights.tsx`; it is removed in Task 10.)

Run, in `e2e/`: `npx playwright test tests/map-assistant.spec.ts -g "campus map lists"`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/campus frontend/src/pages/Browse.tsx e2e/tests/map-assistant.spec.ts
git commit -m "Add the campus explorer list and report panel to Browse"
```

---

### Task 8: The 3D campus scene

**Files:**
- Modify: `frontend/package.json` (three.js packages)
- Create: `frontend/src/components/campus/CampusScene.tsx`
- Modify: `frontend/src/components/campus/CampusExplorer.tsx`
- Create: `e2e/tests/campus-no-webgl.spec.ts`
- Modify: `e2e/tests/map-assistant.spec.ts` (one assertion in the first test)

**Interfaces:**
- Consumes: `SHAPES`, `shapeFor`, `LEVEL_HEIGHT`, `levelY` (Task 5); `HeatIndex`, `heatColor`, `floorKey`; `selectedBuildingCode`; `Theme` from `context/theme.context`.
- Produces: default export `CampusScene` with props `{ buildings: Building[]; index: HeatIndex; selection: PlaceSelection; onSelect: (selection: PlaceSelection) => void; theme: Theme; reducedMotion: boolean }`. The scene's wrapper has class `campus-scene`. When the model cannot be shown, `CampusExplorer` renders an element with `data-testid="campus-scene-fallback"`.

- [ ] **Step 1: Install three.js**

Run, in `frontend/`:

```bash
npm install three@^0.187.0 @react-three/fiber@^9.8.2 @react-three/drei@^10.7.9
npm install -D @types/three@^0.187.0
```

- [ ] **Step 2: Write the failing browser tests**

Create `e2e/tests/campus-no-webgl.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

// A browser with WebGL switched off, like an old phone or a locked-down lab PC.
test.use({ launchOptions: { args: ['--disable-3d-apis'] } });

test('without WebGL the campus list still works and a notice replaces the model', async ({ page }) => {
  await page.goto('/browse');
  await page.getByRole('tab', { name: 'Campus map' }).click();

  await expect(page.getByTestId('campus-scene-fallback')).toBeVisible();
  await expect(page.locator('.campus-scene canvas')).toHaveCount(0);

  const places = page.getByRole('navigation', { name: 'Campus places' });
  await places.getByRole('button', { name: /^A3 building, \d+ reports?$/ }).click();
  await expect(page.getByRole('region', { name: 'Reports at this place' }).getByRole('heading', { name: 'A3 building' })).toBeVisible();
});
```

In `e2e/tests/map-assistant.spec.ts`, in the test `campus map lists reports by building, floor and area`, add after the line that clicks the `Campus map` tab:

```ts
  // The 3D model, or its notice where the test browser has no WebGL.
  await expect(page.locator('.campus-scene canvas, [data-testid="campus-scene-fallback"]').first()).toBeVisible();
```

- [ ] **Step 3: Run the tests to verify they fail**

Run, in `e2e/`: `npx playwright test tests/campus-no-webgl.spec.ts tests/map-assistant.spec.ts -g "campus"`
Expected: both FAIL, because neither `.campus-scene` nor the fallback exists yet.

- [ ] **Step 4: Create the scene**

Create `frontend/src/components/campus/CampusScene.tsx`:

```tsx
import { Html, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { LEVEL_HEIGHT, levelY, shapeFor, type PlaceShape } from '../../campus/geometry';
import { NO_REPORTS, floorKey, heatColor, type HeatIndex } from '../../campus/heat';
import { selectedBuildingCode } from '../../campus/selection';
import type { Theme } from '../../context/theme.context';
import type { Building, PlaceSelection } from '../../types/campus';

export interface CampusSceneProps {
  buildings: Building[];
  index: HeatIndex;
  selection: PlaceSelection;
  onSelect: (selection: PlaceSelection) => void;
  theme: Theme;
  /** Floors jump apart instead of sliding. */
  reducedMotion: boolean;
}

/** Space between floors: tight normally, wide for the selected building so each floor can be clicked. */
const CLOSED_GAP = 0.2;
const OPEN_GAP = 3;
const GROUND = { light: '#e9ece4', dark: '#1c2620' } as const;
const LABEL_CLASS =
  'pointer-events-none whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 shadow ring-1 ring-slate-200';

type PlaceProps = Omit<CampusSceneProps, 'buildings'> & { shape: PlaceShape; building: Building };

/** A pointer that moved this far between press and release was a drag, not a click. */
const wasDrag = (event: ThreeEvent<MouseEvent>) => event.delta > 6;

const hover = {
  onPointerOver: (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    document.body.style.cursor = '';
  },
};

/** Moves smoothly towards `target`. Frames are only drawn while it is moving. */
const useEased = (target: number, instant: boolean) => {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useFrame((state, delta) => {
    if (current.current === target) return;
    // After an idle spell the first delta is huge; cap it so the motion still shows.
    const step = Math.min(delta, 1 / 30);
    const next = instant ? target : current.current + (target - current.current) * Math.min(1, step * 9);
    current.current = Math.abs(next - target) < 0.02 ? target : next;
    setValue(current.current);
    state.invalidate();
  });
  return value;
};

/** A building: one slab per floor, coloured by its building total, or per floor when selected. */
const BuildingBlocks = ({ shape, building, index, selection, onSelect, theme, reducedMotion }: PlaceProps) => {
  const openCode = selectedBuildingCode(selection);
  const selected = openCode === building.code;
  const faded = openCode !== null && !selected;
  const gap = useEased(selected ? OPEN_GAP : CLOSED_GAP, reducedMotion);
  const totals = index.buildings.get(building.code) ?? NO_REPORTS;
  // The basement is below ground, so it only shows once the building is opened up.
  const floors = building.floors.filter((floor) => selected || floor.level >= 0);
  const minLevel = Math.min(...floors.map((floor) => floor.level));
  const top = levelY(Math.max(...floors.map((floor) => floor.level)), minLevel, gap) + LEVEL_HEIGHT / 2;
  const anchor = shape.blocks[0];
  const selectedLevel = selected && (selection.kind === 'floor' || selection.kind === 'area') ? selection.floorLevel : undefined;

  return (
    <group>
      {floors.map((floor) => {
        const floorTotals = index.floors.get(floorKey(building.code, floor.level)) ?? NO_REPORTS;
        const colour = selected
          ? heatColor(floorTotals.total, index.maxFloor, theme)
          : heatColor(totals.total, index.maxBuilding, theme);
        const y = levelY(floor.level, minLevel, gap);
        const active = selectedLevel === floor.level;
        const pick = (event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          if (wasDrag(event)) return;
          onSelect(
            selected
              ? { kind: 'floor', buildingCode: building.code, floorLevel: floor.level }
              : { kind: 'building', buildingCode: building.code }
          );
        };
        return (
          <group key={floor.level}>
            {shape.blocks.map((block, blockIndex) => (
              <mesh key={blockIndex} position={[block.x, y, block.z]} rotation={[0, block.rotation, 0]} onClick={pick} {...hover}>
                <boxGeometry args={[block.width, LEVEL_HEIGHT - 0.3, block.depth]} />
                <meshStandardMaterial
                  color={colour}
                  transparent
                  opacity={faded ? 0.25 : 1}
                  emissive={active ? '#ffffff' : '#000000'}
                  emissiveIntensity={active ? 0.2 : 0}
                  roughness={0.85}
                />
              </mesh>
            ))}
            {selected && (
              <Html position={[anchor.x + anchor.width / 2 + 4, y, anchor.z]} zIndexRange={[20, 0]}>
                <span className={LABEL_CLASS}>{floor.label} · {floorTotals.total}</span>
              </Html>
            )}
          </group>
        );
      })}
      {!faded && (
        <Html position={[anchor.x, top + 4, anchor.z]} center zIndexRange={[20, 0]}>
          <span className={LABEL_CLASS}>{shape.label} · {totals.total}</span>
        </Html>
      )}
    </group>
  );
};

/** An outdoor place: a low slab in its own colour, or its heat colour once it has reports. */
const FlatPlace = ({ shape, building, index, selection, onSelect, theme }: PlaceProps) => {
  const openCode = selectedBuildingCode(selection);
  const selected = openCode === building.code;
  const faded = openCode !== null && !selected;
  const totals = index.buildings.get(building.code) ?? NO_REPORTS;
  const colour = totals.total > 0 ? heatColor(totals.total, index.maxBuilding, theme) : shape.base ?? heatColor(0, 0, theme);
  const anchor = shape.blocks[0];
  const pick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (wasDrag(event)) return;
    onSelect(selected ? { kind: 'campus' } : { kind: 'building', buildingCode: building.code });
  };

  return (
    <group>
      {shape.blocks.map((block, blockIndex) => (
        <mesh key={blockIndex} position={[block.x, 0.25, block.z]} rotation={[0, block.rotation, 0]} onClick={pick} {...hover}>
          <boxGeometry args={[block.width, 0.5, block.depth]} />
          <meshStandardMaterial
            color={colour}
            transparent
            opacity={faded ? 0.3 : 1}
            emissive={selected ? '#ffffff' : '#000000'}
            emissiveIntensity={selected ? 0.2 : 0}
            roughness={0.9}
          />
        </mesh>
      ))}
      {!faded && (
        <Html position={[anchor.x, 3, anchor.z]} center zIndexRange={[20, 0]}>
          <span className={LABEL_CLASS}>{shape.label} · {totals.total}</span>
        </Html>
      )}
    </group>
  );
};

/** Puts the camera back where it started whenever `signal` changes. */
const ResetView = ({ signal }: { signal: number }) => {
  const controls = useThree((state) => state.controls) as { reset?: () => void } | null;
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (signal === 0) return;
    controls?.reset?.();
    invalidate();
  }, [signal, controls, invalidate]);
  return null;
};

/** The 3D campus. Drag to rotate, scroll or pinch to zoom, click a building, then a floor. */
const CampusScene = ({ buildings, index, selection, onSelect, theme, reducedMotion }: CampusSceneProps) => {
  const [resetSignal, setResetSignal] = useState(0);

  // Never leave the pointer cursor behind when the scene goes away mid-hover.
  useEffect(
    () => () => {
      document.body.style.cursor = '';
    },
    []
  );

  return (
    <div className="campus-scene relative overflow-hidden rounded-lg border border-slate-200 bg-white" style={{ height: 'min(62vh, 520px)' }}>
      <div
        role="img"
        aria-label="3D model of the PICT campus, coloured by number of reports. The list of places next to it gives the same information."
        className="h-full w-full"
      >
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ position: [75, 110, 150], fov: 38, near: 1, far: 1500 }}>
          <ambientLight intensity={1.5} />
          <directionalLight position={[80, 140, 60]} intensity={2} />
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -0.05, 0]}
            onClick={(event) => {
              if (!wasDrag(event)) onSelect({ kind: 'campus' });
            }}
          >
            <planeGeometry args={[230, 230]} />
            <meshStandardMaterial color={GROUND[theme]} roughness={1} />
          </mesh>
          {buildings.map((building) => {
            // A place the database knows but the model has no shape for is list-only.
            const shape = shapeFor(building.code);
            if (!shape) return null;
            const Place = shape.flat || building.floors.length === 0 ? FlatPlace : BuildingBlocks;
            return (
              <Place
                key={building.code}
                shape={shape}
                building={building}
                index={index}
                selection={selection}
                onSelect={onSelect}
                theme={theme}
                reducedMotion={reducedMotion}
              />
            );
          })}
          <OrbitControls makeDefault enablePan={false} minDistance={60} maxDistance={360} minPolarAngle={0.2} maxPolarAngle={1.45} target={[0, 5, 0]} />
          <ResetView signal={resetSignal} />
        </Canvas>
      </div>
      <button
        type="button"
        onClick={() => setResetSignal((count) => count + 1)}
        className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Reset view
      </button>
      <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-slate-500">
        Drag to rotate · scroll or pinch to zoom · click a building, then a floor
      </p>
    </div>
  );
};

export default CampusScene;
```

- [ ] **Step 5: Load the scene lazily in the explorer, with a fallback**

In `frontend/src/components/campus/CampusExplorer.tsx`:

Replace the first import line with:

```tsx
import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
```

Add this import with the others:

```tsx
import { useTheme } from '../../hooks/useTheme';
```

Add, after the imports and before `interface CampusExplorerProps`:

```tsx
// three.js is large, so it is fetched only when a campus map is first opened.
const CampusScene = lazy(() => import('./CampusScene'));

const supportsWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

/** Shows `fallback` if the scene's code fails to load or the scene throws. */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const SceneNotice = () => (
  <div
    data-testid="campus-scene-fallback"
    className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600"
  >
    The 3D model can't be shown on this device. Use the list of places to explore the campus.
  </div>
);
```

Inside the component, add after the `selection` state line:

```tsx
  const { theme } = useTheme();
  const [webgl] = useState(supportsWebGL);
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
```

Replace the final `return (...)` of the component with:

```tsx
  return (
    <div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {webgl ? (
          <SceneBoundary fallback={<SceneNotice />}>
            <Suspense fallback={<div className="animate-pulse rounded-lg border border-slate-200 bg-white" style={{ height: 'min(62vh, 520px)' }} aria-label="Loading the 3D model" />}>
              <CampusScene
                buildings={buildings}
                index={index}
                selection={selection}
                onSelect={setSelection}
                theme={theme}
                reducedMotion={reducedMotion}
              />
            </Suspense>
          </SceneBoundary>
        ) : (
          <SceneNotice />
        )}
        <CampusList buildings={buildings} index={index} selection={selection} onSelect={setSelection} />
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {caption && <span>{caption}</span>}
        <HeatLegend max={index.maxBuilding} />
        {index.unplaced.total > 0 && <span>{reportCount(index.unplaced.total)} from before the campus model are not placed yet.</span>}
      </p>
      <PlacePanel mode={mode} selection={selection} buildings={buildings} index={index} filters={filters} />
    </div>
  );
```

- [ ] **Step 6: Run the checks**

Run, in `frontend/`: `npm run lint` then `npm run build`
Expected: both succeed, and the build output lists a separate chunk whose name starts with `CampusScene`.

Run, in `e2e/`: `npx playwright test tests/campus-no-webgl.spec.ts tests/map-assistant.spec.ts -g "campus"`
Expected: both PASS.

- [ ] **Step 7: Check the model by eye**

Start the app (`npm run dev` in `frontend/`, with the local stack running), sign in, open Browse → Campus map, and confirm each of these. Fix anything that fails before committing.

1. Thirteen places are drawn and labelled; A1 and A3 are long bars turned slightly, with A2 joining them on the west side and the lawn between them.
2. Dragging rotates, scrolling zooms, and "Reset view" returns to the starting angle.
3. Clicking a building spreads its floors apart, fades the others and shows floor labels; clicking a floor highlights it and the panel below lists that floor's reports. Clicking the ground closes the building.
4. Clicking F shows a Basement slab that is not visible while F is closed.
5. Selecting in the list highlights the same place in the model, and the reverse.
6. Switch to dark theme from the account menu: the ground, labels and legend are readable.
7. At a 390 px wide window the list sits under the model and the page still scrolls.

- [ ] **Step 8: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/components/campus/CampusScene.tsx frontend/src/components/campus/CampusExplorer.tsx e2e/tests/campus-no-webgl.spec.ts e2e/tests/map-assistant.spec.ts
git commit -m "Add the 3D campus model with floor drill-down"
```

---

### Task 9: Report form and chat helper use places

**Files:**
- Create: `frontend/src/components/campus/LocationPicker.tsx`
- Modify: `frontend/src/components/items/ItemForm.tsx`, `frontend/src/types/item.ts`, `frontend/src/api/items.ts`, `frontend/src/api/assistant.ts`
- Modify: `e2e/tests/handover.spec.ts` (near lines 37 and 41), `e2e/tests/map-assistant.spec.ts` (the chat helper test)

**Interfaces:**
- Consumes: `useCampusStructure` (Task 6); `areaOptions`, `placeForSave`, `resolveAreaId`, `samePlace` (Task 5); `PlaceValue`, `EMPTY_PLACE`.
- Produces: `<LocationPicker buildings value onChange verb required disabled? />` rendering selects with ids `building`, `floor`, `area`. `ItemPayload.place?: PlaceValue` replaces `ItemPayload.location`. `Item.location` is now `string`. Frontend `AssistantDraft` has `building?: string; level?: number; area?: string` instead of `location`.

- [ ] **Step 1: Update the browser tests first**

In `e2e/tests/handover.spec.ts`, after the line `await finder.locator('#contactInfo').fill('Computer lab desk');` add:

```ts
  await finder.locator('#building').selectOption('A3');
  await finder.locator('#floor').selectOption('2');
```

and after the line `const itemUrl = new URL(finder.url()).pathname;` add:

```ts
  await expect(finder.getByText('A3 building, 2nd floor').first()).toBeVisible();
```

In `e2e/tests/map-assistant.spec.ts`, in the test `chat helper finds a match by meaning and pre-fills a lost report`, replace the line that expects `/You lost "Grey Casio calculator" at the Library/` with:

```ts
  await expect(helper.getByText(/You lost "Grey Casio calculator" at Library, A2 building, 1st floor/)).toBeVisible();
```

and replace the line `await expect(page.locator('#location')).toHaveValue('Library');` with:

```ts
  await expect(page.locator('#building')).toHaveValue('A2');
  await expect(page.locator('#floor')).toHaveValue('1');
  await expect(page.locator('#area option:checked')).toHaveText('Library');
```

- [ ] **Step 2: Run the tests to verify they fail**

Run, in `e2e/`: `npx playwright test tests/handover.spec.ts tests/map-assistant.spec.ts -g "found item|chat helper"`
Expected: both FAIL. The handover test cannot find `#building`.

- [ ] **Step 3: Create the picker**

Create `frontend/src/components/campus/LocationPicker.tsx`:

```tsx
import { areaOptions } from '../../campus/selection';
import type { Building, PlaceValue } from '../../types/campus';

interface LocationPickerProps {
  buildings: Building[];
  value: PlaceValue;
  onChange: (value: PlaceValue) => void;
  /** For the question: "Where was it lost?" */
  verb: 'lost' | 'found';
  /** False while an existing report's place is untouched, so old reports can stay unplaced. */
  required: boolean;
  disabled?: boolean;
}

/**
 * Building, then floor, then an optional area. Renders one `.form-field` per
 * select so it slots into the report form's grid. Outdoor places have no
 * floor; a single-floor building picks its floor automatically.
 */
const LocationPicker = ({ buildings, value, onChange, verb, required, disabled = false }: LocationPickerProps) => {
  const building = buildings.find((candidate) => candidate.code === value.buildingCode);
  const floor = building?.floors.find((candidate) => candidate.level === value.floorLevel);
  const areas = areaOptions(floor, value.areaId);
  const ofKind = (kind: Building['kind']) => buildings.filter((candidate) => candidate.kind === kind);

  const chooseBuilding = (code: string) => {
    const next = buildings.find((candidate) => candidate.code === code);
    onChange({ buildingCode: code, floorLevel: next?.floors.length === 1 ? next.floors[0].level : null, areaId: null });
  };

  return (
    <>
      <div className="form-field">
        <label htmlFor="building">Where was it {verb}?</label>
        <select id="building" required={required} disabled={disabled} value={value.buildingCode} onChange={(event) => chooseBuilding(event.target.value)}>
          <option value="">{disabled ? 'Loading places…' : 'Choose a building or place'}</option>
          <optgroup label="Buildings">
            {ofKind('building').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </optgroup>
          <optgroup label="Outdoors">
            {ofKind('outdoor').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </optgroup>
          {ofKind('unplaced').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
        </select>
      </div>

      {building && building.floors.length > 0 && (
        <div className="form-field">
          <label htmlFor="floor">Which floor?</label>
          <select
            id="floor"
            required={required}
            value={value.floorLevel === null ? '' : String(value.floorLevel)}
            onChange={(event) => onChange({ ...value, floorLevel: event.target.value === '' ? null : Number(event.target.value), areaId: null })}
          >
            <option value="">Choose a floor</option>
            {building.floors.map((candidate) => (
              <option key={candidate.level} value={candidate.level}>
                {candidate.label}{candidate.departments ? ` (${candidate.departments})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {floor && areas.length > 0 && (
        <div className="form-field">
          <label htmlFor="area">Exact spot (optional)</label>
          <select id="area" value={value.areaId ?? ''} onChange={(event) => onChange({ ...value, areaId: event.target.value || null })}>
            <option value="">Not sure / anywhere on this floor</option>
            {areas.map((area) => <option key={area.id} value={area.id}>{area.name}{area.active ? '' : ' (retired)'}</option>)}
          </select>
        </div>
      )}
    </>
  );
};

export default LocationPicker;
```

- [ ] **Step 4: Switch the payload and draft types**

In `frontend/src/types/item.ts`:

Change the import added in Task 6 to:

```ts
import type { PlaceFilter, PlaceValue } from './campus';
```

In `Item`, replace `location: CampusLocation;` with:

```ts
  /** A label written by the database, e.g. "A2 building, 1st floor, Library". */
  location: string;
```

In `ItemPayload`, replace `location: CampusLocation;` with:

```ts
  /** Building, floor and area. Left out when an existing report's place is unchanged. */
  place?: PlaceValue;
```

In `frontend/src/api/items.ts`, in `fields`, replace the line `if (payload.location !== undefined) row.location = payload.location;` with:

```ts
  if (payload.place) {
    row.building_code = payload.place.buildingCode;
    row.floor_level = payload.place.floorLevel;
    row.area_id = payload.place.areaId;
  }
```

In `frontend/src/api/assistant.ts`, replace the `AssistantDraft` interface with:

```ts
export interface AssistantDraft {
  type?: 'LOST' | 'FOUND';
  category?: Item['category'];
  /** A building code, e.g. "A2". */
  building?: string;
  level?: number;
  /** An area name on that floor, e.g. "Library". */
  area?: string;
  itemDate?: string;
  title?: string;
  description?: string;
}
```

- [ ] **Step 5: Use the picker in the report form**

In `frontend/src/components/items/ItemForm.tsx`:

Replace the import block from `import Button` down to the closing `} from '../../types/item';` with:

```tsx
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import Icon from '../common/Icon';
import LocationPicker from '../campus/LocationPicker';
import { placeForSave, resolveAreaId, samePlace } from '../../campus/selection';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import { EMPTY_PLACE, type PlaceValue } from '../../types/campus';
import {
  ITEM_CATEGORIES,
  MAX_ITEM_IMAGES,
  getItemImages,
  type Item,
  type ItemImage,
  type ItemPayload,
  type ItemType,
} from '../../types/item';
```

Replace the `prefill?:` line in `ItemFormProps` with:

```tsx
  /** Starting values for a new report (from the chat helper). `area` is an area name. */
  prefill?: Partial<Pick<ItemPayload, 'title' | 'description' | 'category' | 'itemDate'>> & { building?: string; level?: number; area?: string };
```

Replace the line `const [location, setLocation] = useState(initialItem?.location || prefill?.location || CAMPUS_LOCATIONS[0]);` with:

```tsx
  const { buildings, loading: placesLoading, error: placesError, reload: reloadPlaces } = useCampusStructure();
  // The place the report had when the form opened (edit only). Old reports may have none.
  const initialPlace = useMemo<PlaceValue | undefined>(
    () => initialItem && { buildingCode: initialItem.buildingCode ?? '', floorLevel: initialItem.floorLevel ?? null, areaId: initialItem.areaId ?? null },
    [initialItem]
  );
  const [place, setPlace] = useState<PlaceValue>(
    () => initialPlace ?? { ...EMPTY_PLACE, buildingCode: prefill?.building ?? '', floorLevel: prefill?.level ?? null }
  );
  // An existing report whose place is untouched is saved without one, so old reports stay editable.
  const placeRequired = !initialPlace || !samePlace(place, initialPlace);
  // The chat helper names an area; look up its id once the campus has loaded.
  const pendingArea = useRef(prefill?.area);
  useEffect(() => {
    if (!pendingArea.current || buildings.length === 0) return;
    const areaId = resolveAreaId(buildings, place.buildingCode, place.floorLevel, pendingArea.current);
    pendingArea.current = undefined;
    if (areaId) setPlace((current) => ({ ...current, areaId }));
  }, [buildings]);
```

In `handleSubmit`, replace the line `location,` with:

```tsx
        place: placeForSave(place, initialPlace),
```

Replace the location field (the `<div className="form-field">` that contains `<label htmlFor="location">` and its `<select id="location">`) with:

```tsx
          {initialItem && !initialItem.buildingCode && (
            <p className="form-field form-field--full text-sm text-slate-600">
              This report was saved as “{initialItem.location}” before the campus model existed. Choose a place below to put it on the model, or leave it as it is.
            </p>
          )}
          <LocationPicker
            buildings={buildings}
            value={place}
            onChange={setPlace}
            verb={type === 'LOST' ? 'lost' : 'found'}
            required={placeRequired}
            disabled={placesLoading}
          />
          {placesError && (
            <p className="form-field form-field--full app-error" role="alert">
              {placesError}{' '}
              <button type="button" className="underline" onClick={() => void reloadPlaces()}>Try again</button>
            </p>
          )}
```

- [ ] **Step 6: Run the checks**

Run, in `frontend/`: `npm test`, then `npm run lint`, then `npm run build`
Expected: all succeed.

Run, in `e2e/`: `npm test`
Expected: the whole suite PASSES. This is the first task since Task 2 where every browser test is green.

- [ ] **Step 7: Check an old report by hand**

With the app running, create an unplaced report directly in the local database, then edit it in the app:

```bash
npx supabase db query "alter table campus.items disable trigger items_before_write; insert into campus.items (reporter_id, reporter_name, type, title, description, category, location, item_date, contact_info) select id, name, 'FOUND', 'Old style report', 'Saved before the campus model', 'Other', 'Hostel', current_date, 'x' from campus.profiles where email = 'guard@pict.edu'; alter table campus.items enable trigger items_before_write;"
```

Sign in as the guard (`guard@pict.edu` / `pict123`), open the report, choose Edit, and confirm:

1. The note about “Hostel” shows and the building select is empty.
2. Changing only the title and saving works; the report still shows `Hostel`.
3. Choosing Boys' hostel and a floor, then saving, changes the location to `Boys' hostel, <floor>`.

If `npx supabase db query` is not available in the installed CLI, run the same SQL in the local Studio SQL editor (the URL is printed by `npm run db:status`).

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/campus/LocationPicker.tsx frontend/src/components/items/ItemForm.tsx frontend/src/types/item.ts frontend/src/api/items.ts frontend/src/api/assistant.ts e2e/tests/handover.spec.ts e2e/tests/map-assistant.spec.ts
git commit -m "Report form and chat helper record building, floor and area"
```

---

### Task 10: Guard Insights on the campus model; remove Leaflet

**Files:**
- Modify: `frontend/src/components/guard/Insights.tsx`, `frontend/src/pages/GuardDashboard.tsx:133-143`
- Modify: `frontend/src/api/items.ts`, `frontend/src/types/item.ts`, `frontend/tsconfig.app.json`, `frontend/package.json`
- Delete: `frontend/src/components/map/CampusHeatMap.tsx`, `frontend/src/map/campusMap.ts`, `frontend/src/map/leafletSetup.ts`, `frontend/src/types/map.ts`
- Modify: `e2e/tests/map-assistant.spec.ts` (new test)

**Interfaces:**
- Consumes: `CampusExplorer` (Tasks 7-8), `HeatParams` (Task 6), `buildingOfLabel` (Task 5).
- Produces: nothing new. Removes `CAMPUS_LOCATIONS`, `CampusLocation`, `ItemFilters.location`, `getMapSummaryRequest`, `LocationCount`.

- [ ] **Step 1: Write the failing browser test**

In `e2e/tests/map-assistant.spec.ts`, change the helpers import to include `signIn`:

```ts
import { PASSWORD, clientFor, emailFor, registerViaApi, signIn } from './helpers';
```

and add at the end of the file:

```ts
test('guards see every report on the campus model and can filter it', async ({ page }) => {
  await postFoundReport('Insighter', {
    title: 'Insights test steel flask',
    description: 'Steel flask left on a library table',
    category: 'Accessories',
  });

  await signIn(page, '', '', true);
  await page.getByRole('tab', { name: 'Insights' }).click();
  const places = page.getByRole('navigation', { name: 'Campus places' });
  const panel = page.getByRole('region', { name: 'Reports at this place' });

  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await expect(panel.getByRole('link', { name: 'Insights test steel flask' }).first()).toBeVisible();

  // Lost reports only: the found flask drops out of the list.
  await page.getByLabel('Reports to show').selectOption('LOST');
  await expect(panel.getByRole('link', { name: 'Insights test steel flask' })).toHaveCount(0);

  await page.getByLabel('Reports to show').selectOption('ARCHIVED');
  await expect(panel.getByRole('heading', { name: 'A2 building' })).toBeVisible();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run, in `e2e/`: `npx playwright test tests/map-assistant.spec.ts -g "guards see every report"`
Expected: FAIL, because Insights has no navigation named `Campus places`.

- [ ] **Step 3: Switch Insights to the explorer**

In `frontend/src/components/guard/Insights.tsx`:

Replace the first seven lines (the imports) with:

```tsx
import { useEffect, useState } from 'react';
import { getAnalyticsRequest } from '../../api/admin';
import type { HeatParams } from '../../api/campus';
import CampusExplorer from '../campus/CampusExplorer';
import type { Analytics } from '../../types/admin';
import { getErrorMessage } from '../../utils/getErrorMessage';
```

Replace the `mapRows` state line, the `mapView` state line and the first `useEffect` (the one calling `getMapSummaryRequest`) with:

```tsx
  const [mapView, setMapView] = useState<{ subject: 'ALL' | 'LOST' | 'FOUND' | 'RETURNED' | 'ARCHIVED'; days: number }>({ subject: 'ALL', days: 90 });
  const heat: HeatParams = {
    type: mapView.subject === 'LOST' || mapView.subject === 'FOUND' ? mapView.subject : '',
    status: mapView.subject === 'RETURNED' || mapView.subject === 'ARCHIVED' ? mapView.subject : 'ALL',
    days: mapView.days,
  };
```

In the "Reports to show" select, add after the `RETURNED` option:

```tsx
              <option value="ARCHIVED">Archived items</option>
```

Replace the `<CampusHeatMap ... />` element with:

```tsx
          <CampusExplorer
            mode="guard"
            heat={heat}
            caption="Every report in the chosen period. Use it to plan patrols and where to put notices."
          />
```

- [ ] **Step 4: Group the dashboard's location breakdown by building**

In `frontend/src/pages/GuardDashboard.tsx`, add to the imports:

```tsx
import { buildingOfLabel } from '../campus/selection';
```

and in `locationBreakdown`, replace the two lines inside `items.forEach` with:

```tsx
      // Labels read "A2 building, 1st floor, Library"; count by the building part.
      const place = buildingOfLabel(item.location);
      counts.set(place, (counts.get(place) || 0) + 1);
```

- [ ] **Step 5: Remove the Leaflet map and the old location list**

Delete the files:

```bash
git rm frontend/src/components/map/CampusHeatMap.tsx frontend/src/map/campusMap.ts frontend/src/map/leafletSetup.ts frontend/src/types/map.ts
```

In `frontend/src/api/items.ts`: delete the line `import type { LocationCount } from '../types/map';`, delete the line `if (filters.location) query = query.eq('location', filters.location);`, and delete the whole `getMapSummaryRequest` function with its comment (the last 15 lines of the file).

In `frontend/src/types/item.ts`: delete the `CAMPUS_LOCATIONS` constant, delete the line `export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];`, and delete the line `location?: CampusLocation | '';` from `ItemFilters`.

In `frontend/tsconfig.app.json`, change the `types` line to:

```json
    "types": ["vite/client"],
```

Run, in `frontend/`:

```bash
npm uninstall leaflet leaflet.heat react-leaflet @types/leaflet @types/leaflet.heat
```

Confirm nothing still refers to the removed code. Run at the repo root:

```bash
grep -rniE "leaflet|CAMPUS_LOCATIONS|CampusLocation|getMapSummaryRequest|LocationCount|openstreetmap" frontend/src frontend/package.json frontend/tsconfig.app.json
```

Expected: no output.

- [ ] **Step 6: Run the checks**

Run, in `frontend/`: `npm test`, then `npm run lint`, then `npm run build`
Expected: all succeed, and the build output no longer lists a `HeatLayer` chunk.

Run, in `e2e/`: `npm test`
Expected: the whole suite PASSES.

- [ ] **Step 7: Commit**

```bash
git add -A frontend e2e/tests/map-assistant.spec.ts
git commit -m "Show guard insights on the campus model and remove Leaflet"
```

---

### Task 11: Guards manage areas

**Files:**
- Create: `frontend/src/components/guard/AreaEditor.tsx`
- Modify: `frontend/src/components/guard/Insights.tsx`
- Modify: `e2e/tests/map-assistant.spec.ts` (new test)

**Interfaces:**
- Consumes: `addAreaRequest`, `renameAreaRequest`, `setAreaActiveRequest` (Task 6); `useCampusStructure`.
- Produces: `<AreaEditor onChanged?={() => void} />`. Element ids the browser test uses: `area-building`, `area-floor`, `new-area-name`. Button names: `Add area`, `Rename <name>`, `Retire <name>`, `Restore <name>`, `Save name`, `Cancel`.

- [ ] **Step 1: Write the failing browser test**

In `e2e/tests/map-assistant.spec.ts`, change the helpers import to include `runId`:

```ts
import { PASSWORD, clientFor, emailFor, registerViaApi, runId, signIn } from './helpers';
```

and add at the end of the file:

```ts
test('a guard adds, renames and retires an area; reporters see the change', async ({ browser, page }) => {
  const name = `E2E area ${runId}`;
  const renamed = `E2E area ${runId} B`;
  const openEditor = async () => {
    await page.getByRole('tab', { name: 'Insights' }).click();
    await page.locator('#area-building').selectOption('A3');
    await page.locator('#area-floor').selectOption('2');
  };

  await signIn(page, '', '', true);
  await openEditor();
  await page.locator('#new-area-name').fill(name);
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByRole('button', { name: `Rename ${name}` })).toBeVisible();

  // The same name again (in another case) is refused with a clear message.
  await page.locator('#new-area-name').fill(name.toUpperCase());
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByText('That area already exists on this floor')).toBeVisible();

  await page.getByRole('button', { name: `Rename ${name}` }).click();
  await page.getByLabel(`New name for ${name}`).fill(renamed);
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('button', { name: `Retire ${renamed}` })).toBeVisible();

  // A student filing a report on that floor can pick it.
  await registerViaApi(null, 'Areapicker');
  const student = await (await browser.newContext()).newPage();
  await signIn(student, emailFor('Areapicker'));
  const areaOption = async () => {
    await student.goto('/report/found');
    await student.locator('#building').selectOption('A3');
    await student.locator('#floor').selectOption('2');
    return student.locator('#area option', { hasText: renamed });
  };
  await expect(await areaOption()).toHaveCount(1);

  // Retired: gone from new reports.
  await page.getByRole('button', { name: `Retire ${renamed}` }).click();
  await expect(page.getByRole('button', { name: `Restore ${renamed}` })).toBeVisible();
  await expect(await areaOption()).toHaveCount(0);
});
```

The test leaves one retired area named `E2E area <run id> B` on A3's 2nd floor in the local database. Areas cannot be deleted through the API by design, so this is not cleaned up; CI starts from an empty database, and `npm run db:reset` clears a local one.

- [ ] **Step 2: Run the test to verify it fails**

Run, in `e2e/`: `npx playwright test tests/map-assistant.spec.ts -g "guard adds, renames and retires"`
Expected: FAIL, because `#area-building` does not exist.

- [ ] **Step 3: Create the editor**

Create `frontend/src/components/guard/AreaEditor.tsx`:

```tsx
import { useState, type FormEvent } from 'react';
import { addAreaRequest, renameAreaRequest, setAreaActiveRequest } from '../../api/campus';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

interface AreaEditorProps {
  /** Called after any change, so other views of the campus can refresh. */
  onChanged?: () => void;
}

const SELECT_CLASS = 'rounded-lg border border-slate-300 px-3 py-1.5 text-sm';

/**
 * Guards name the rooms and spots on each floor that reporters can pick.
 * Areas are never deleted: retiring one hides it from new reports while old
 * reports keep it.
 */
const AreaEditor = ({ onChanged }: AreaEditorProps) => {
  const { buildings, loading, error: loadError, reload } = useCampusStructure();
  const [buildingCode, setBuildingCode] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const withFloors = buildings.filter((candidate) => candidate.floors.length > 0);
  // Until the guard chooses, show the first building and its lowest floor.
  const building = withFloors.find((candidate) => candidate.code === buildingCode) ?? withFloors[0];
  const floor = building?.floors.find((candidate) => candidate.level === level) ?? building?.floors[0];

  /** Runs one change, then reloads the campus. Returns whether it worked. */
  const save = async (change: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await change();
      await reload();
      onChanged?.();
      return true;
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the area'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!building || !floor || newName.trim().length < 2) return;
    if (await save(() => addAreaRequest(building.code, floor.level, newName))) setNewName('');
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || editing.name.trim().length < 2) return;
    if (await save(() => renameAreaRequest(editing.id, editing.name))) setEditing(null);
  };

  if (loadError) return <p className="app-error mt-4" role="alert">{loadError}</p>;
  if (loading && buildings.length === 0) return <div className="mt-4 h-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading areas" />;
  if (!building || !floor) return null;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="area-building" className="block text-xs font-medium text-slate-500">Building</label>
          <select
            id="area-building"
            className={SELECT_CLASS}
            value={building.code}
            onChange={(event) => {
              setBuildingCode(event.target.value);
              setLevel(null);
              setEditing(null);
            }}
          >
            {withFloors.map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="area-floor" className="block text-xs font-medium text-slate-500">Floor</label>
          <select
            id="area-floor"
            className={SELECT_CLASS}
            value={floor.level}
            onChange={(event) => {
              setLevel(Number(event.target.value));
              setEditing(null);
            }}
          >
            {building.floors.map((candidate) => <option key={candidate.level} value={candidate.level}>{candidate.label}</option>)}
          </select>
        </div>
      </div>

      {error && <p className="app-error mt-3" role="alert">{error}</p>}

      <ul className="mt-4 divide-y divide-slate-100">
        {floor.areas.length === 0 && <li className="py-2 text-sm text-slate-500">No areas on this floor yet.</li>}
        {floor.areas.map((area) =>
          editing?.id === area.id ? (
            <li key={area.id} className="py-2">
              <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`New name for ${area.name}`}
                  className={SELECT_CLASS}
                  value={editing.name}
                  minLength={2}
                  maxLength={60}
                  required
                  onChange={(event) => setEditing({ id: area.id, name: event.target.value })}
                />
                <Button type="submit" loading={busy}>Save name</Button>
                <Button type="button" variant="quiet" onClick={() => setEditing(null)}>Cancel</Button>
              </form>
            </li>
          ) : (
            <li key={area.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={area.active ? 'text-slate-900' : 'text-slate-500 line-through'}>{area.name}</span>
              {!area.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Retired</span>}
              <span className="ml-auto flex gap-2">
                <Button type="button" variant="quiet" disabled={busy} aria-label={`Rename ${area.name}`} onClick={() => setEditing({ id: area.id, name: area.name })}>
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="quiet"
                  disabled={busy}
                  aria-label={`${area.active ? 'Retire' : 'Restore'} ${area.name}`}
                  onClick={() => void save(() => setAreaActiveRequest(area.id, !area.active))}
                >
                  {area.active ? 'Retire' : 'Restore'}
                </Button>
              </span>
            </li>
          )
        )}
      </ul>

      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="new-area-name" className="block text-xs font-medium text-slate-500">
            Add an area to {building.name}, {floor.label.toLowerCase()}
          </label>
          <input
            id="new-area-name"
            className={SELECT_CLASS}
            value={newName}
            minLength={2}
            maxLength={60}
            required
            placeholder="e.g. Lab 204"
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <Button type="submit" loading={busy}>Add area</Button>
      </form>
    </div>
  );
};

export default AreaEditor;
```

- [ ] **Step 4: Put the editor under the campus model in Insights**

In `frontend/src/components/guard/Insights.tsx`, add the import:

```tsx
import AreaEditor from './AreaEditor';
```

Add a state line next to `mapView`:

```tsx
  // Bumped when areas change, so the campus model reloads its structure.
  const [campusVersion, setCampusVersion] = useState(0);
```

Add `key={campusVersion}` to the `<CampusExplorer ...>` element:

```tsx
          <CampusExplorer
            key={campusVersion}
            mode="guard"
            heat={heat}
            caption="Every report in the chosen period. Use it to plan patrols and where to put notices."
          />
```

Immediately after the closing `</div>` of the "Campus heat map" card (before the `<div className="grid gap-6 lg:grid-cols-2">` that holds the ranked lists), add:

```tsx
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Areas on each floor</h3>
        <p className="mt-1 text-sm text-slate-600">
          Name the rooms and spots people can pick when they report an item. Retired areas stay on old reports.
        </p>
        <AreaEditor onChanged={() => setCampusVersion((version) => version + 1)} />
      </div>
```

- [ ] **Step 5: Run the checks**

Run, in `frontend/`: `npm run lint` then `npm run build`
Expected: both succeed.

Run, in `e2e/`: `npm test`
Expected: the whole suite PASSES, including `a guard adds, renames and retires an area`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/guard/AreaEditor.tsx frontend/src/components/guard/Insights.tsx e2e/tests/map-assistant.spec.ts
git commit -m "Let guards add, rename and retire areas"
```

---

### Task 12: Docs, rollout notes and full verification

**Files:**
- Modify: `README.md` (lines 18, 20, 44-46, 80-83), `DEPLOY.md` (new section before `## Redis (Upstash)`)

**Interfaces:**
- Consumes: everything above.
- Produces: documentation only.

- [ ] **Step 1: Update the README**

In `README.md`, in the structure block, replace these two lines:

```
├── components/      common/, items/, layout/, claims/, guard/, map/, assistant/
```
```
├── map/             campus map coordinates (estimates - edit campusMap.ts)
```

with:

```
├── components/      common/, items/, layout/, claims/, guard/, campus/, assistant/
```
```
├── campus/          3D campus model logic: building shapes (geometry.ts), heat, selection
```

Replace the Guard desk bullet:

```
- **Guard desk**: desk intake, pickup by code or camera QR scan, unclaimed
  items (donate/dispose), People (roles, suspensions, history), insights,
  campus heat map, and an activity log.
```

with:

```
- **Campus model**: a 3D model of the PICT campus coloured by report count.
  Pick a building, a floor and an area to see what was lost or found there.
  Reports record building + floor (and an optional area).
- **Guard desk**: desk intake, pickup by code or camera QR scan, unclaimed
  items (donate/dispose), People (roles, suspensions, history), insights on
  the campus model across all reports, an editor for the areas on each
  floor, and an activity log.
```

Replace the Testing code block with:

```bash
npm run test:unit           # chat helper place parsing (repo root, no database)
npm run test:db             # RLS and rule tests (repo root)
cd e2e && npm install && npx playwright install chromium && npm test
cd frontend && npm test && npm run lint && npm run build
```

- [ ] **Step 2: Add the rollout notes to the deploy guide**

In `DEPLOY.md`, add this section immediately before the line `## Redis (Upstash)`:

````markdown
## Upgrading to the 3D campus model

Three migrations (`20261110100000` to `20261110102000`) add buildings, floors
and areas, give each report a building and floor, and replace the old map
function. After they run, the old frontend's report form is rejected by the
database, so do these three steps in one sitting:

```bash
npx supabase db push --remote
npx supabase functions deploy assistant --remote
# then deploy the frontend (section 4)
```

**Existing reports are kept.** A report is placed on the model only when its
old location means exactly one place: Library, Auditorium, Canteen, Canteen
Area, Sports Ground and Sports Field. Reports under Main Building, Labs,
Computer Lab, Hostel, Parking, Parking Lot and Other keep their old location
text and show under "Old reports not placed yet"; the reporter or a guard can
place them from the edit form.

To see the split before pushing, run this in the SQL editor:

```sql
select location, count(*) from campus.items group by location order by count(*) desc;
```

and afterwards:

```sql
select count(*) filter (where building_code is null) as not_placed, count(*) as total from campus.items;
```

Building shapes live in `frontend/src/campus/geometry.ts`. Buildings and
floors are seeded by the first migration; guards add areas in the app
(Guard desk → Insights → Areas on each floor).
````

- [ ] **Step 3: Run everything**

With the local stack running, run each and confirm it passes:

```bash
npm run test:unit
npm run test:db
npx supabase db advisors --level warn
cd frontend && npm test && npm run lint && npm run build && cd ..
cd e2e && npm test && cd ..
```

Expected: every command exits 0. Then prove the migrations apply from scratch, which is what CI does:

```bash
npm run db:reset
npm run test:db
```

Expected: the reset applies all six migrations with no error and every database test passes. (`db:reset` wipes local data only.)

- [ ] **Step 4: Final check by eye**

Repeat the seven checks from Task 8 Step 7, then as the guard open Insights and confirm:

1. The model shows all reports; changing "Reports to show" and "Time period" changes the counts and the listed reports together.
2. Selecting a floor lists its reports with status badges, each linking to the report.
3. Adding an area under "Areas on each floor" makes it appear in the report form for that floor.

- [ ] **Step 5: Commit**

```bash
git add README.md DEPLOY.md
git commit -m "Document the campus model and its rollout"
```

- [ ] **Step 6: Record the work (owner's standing rule)**

Run `graphify update . --force` at the repo root (`--force` because map code was deleted). In the Obsidian vault, update `C:\Obsidian\karan-claude\Campus Lost and Found\3D Campus Model Design 2026-11-10.md`: set `status` to "implemented on branch feature/campus-3d-model, not deployed" and add a short "What was built" list naming the three migrations, the `campus/` modules and the `CampusExplorer` component. Do not push the branch or deploy; the owner decides when.

---

## Self-Review Notes

- **Spec coverage:** campus data and seeds (Task 1); place columns, rules, label and legacy placement (Task 2); `campus_heat`, hot spots, match bonus (Task 3); chat helper (Tasks 4, 9); units table (Tasks 5-9, 11); model behaviour and fallback (Task 8); Browse (Task 7); report form (Task 9); guard Insights and area editor (Tasks 10, 11); removals (Task 10); error handling (Tasks 7, 8, 9, 11); testing (every task); rollout (Task 12).
- **Points where the spec was updated to match this plan:** `CampusExplorer` takes heat filters and loads rows itself. Place names and counts are always-visible labels on the model rather than hover tooltips, which also works on touch screens. A rejected save shows the database's message in the form's existing error banner. The chat helper's parser tests run with `node:test` at the repo root (it lives outside `frontend/`); Vitest covers the frontend modules.
- **Names used across tasks:** `PlaceValue`, `PlaceSelection`, `PlaceFilter`, `HeatRow`, `HeatParams`, `HeatIndex`, `buildHeatIndex`, `heatColor`, `floorKey`, `selectionToFilter`, `placeForSave`, `areaOptions`, `resolveAreaId`, `buildingOfLabel`, `shapeFor`, `levelY`, `getCampusStructureRequest`, `getCampusHeatRequest`, `useCampusStructure`, `CampusExplorer`, `CampusScene`, `LocationPicker`, `AreaEditor`.
