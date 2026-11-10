# PICT 3D campus model and heat view: design

Date: 2026-11-10
Status: reviewed by the owner on 2026-11-10 (canteen floors and parking corrected)

## Goal

Replace the OpenStreetMap view with a custom 3D model of the PICT campus.
Buildings and floors are coloured by how many lost/found reports they have.
Anyone can click a building, then a floor, then an area, and see the items
there. Guards get the same model over every report, with filters.

Success means:

- A student can answer "what has been found on the 2nd floor of A3?" in three clicks.
- A guard can see where reports cluster across any period and status, down to single reports.
- A new report records building and floor, with an optional area.
- No existing report is lost or silently moved to a wrong place.

## Decisions made with the owner

| Question | Decision |
|---|---|
| Look | Rotatable low-poly 3D model |
| Report precision | Building + floor required, area optional |
| Existing reports | Real data. Keep them; never guess a building |
| Campus layout source | Satellite footprints + the owner's labels (below) |

## Campus data (as given by the owner)

Floors are stored as integer levels: -1 basement, 0 ground, 1 first, and so on.

| Code | Place | Kind | Levels | Known contents |
|---|---|---|---|---|
| A1 | A1 building | building | 0 to 5 | 0: E&TC. 1: Admin office, T&P office. 2: Computer Engineering. 3: IT |
| A2 | A2 building | building | 0 to 3 | 0: E&TC. 1: Library, Reading hall. 2: Computer Engineering. 3: IT |
| A3 | A3 building | building | 0 to 5 | 0: E&TC. 2: Computer Engineering. 3, 4: IT. 5: AI&DS, ECE |
| F | F building | building | -1 to 5 | -1: Gym, Table tennis. 0: Main auditorium. 1 to 5: first-year classes |
| CANTEEN | Canteen building | building | 0 to 5 | 0, 1: Canteen |
| GH | Girls' hostel | building | 0 to 5 | Rooms |
| BH | Boys' hostel | building | 0 to 5 | Rooms |
| FABLAB | Fab Lab | building | 0 | Fab Lab |
| EDC | Sports dept / EDC | building | 0 | Sports department, EDC, Robotics club workshop |
| BASKETBALL | Basketball court | outdoor | none | |
| GROUND | Volleyball / cricket ground | outdoor | none | |
| LAWN | Lawn | outdoor | none | |
| GATE | Main gate | outdoor | none | South of the F building |
| OTHER | Not sure / somewhere else | unplaced | none | Not drawn on the model |

Notes:

- "5 floors" means ground + 5 for A1, A3, F, the canteen and both hostels.
- Levels with no known contents (A1 levels 4 and 5, A3 level 1, canteen
  levels 2 to 5 and hostel floors) get a plain label such as "2nd floor" and
  no department text.
- Parking is not modelled (owner's decision).

Seeded areas (named spots on a floor): Library and Reading hall (A2, 1),
Admin office and T&P office (A1, 1), Main auditorium (F, 0), Gym and Table
tennis (F, -1), Canteen (CANTEEN, 0 and CANTEEN, 1), Sports department, EDC
and Robotics club workshop (EDC, 0), Fab Lab (FABLAB, 0). Every building floor also gets "Corridor", "Staircase"
and "Washroom". Guards add the rest in the app.

## Geometry

Footprints are traced from Esri World Imagery, zoom 19, tiles x 369695 to
369699 and y 234783 to 234787, stitched into a 1280 px square. One pixel is
0.283 m. Values are pixel boxes `x1,y1,x2,y2` in that image and are accurate
to about 3 m, which is enough for a stylised model.

| Code | Footprint (px) | Notes |
|---|---|---|
| GH | 462,335,582,390 and 445,390,575,440 | Two joined blocks |
| CANTEEN | 585,307,677,385 | |
| BH | 687,287,785,387 | |
| BASKETBALL | 465,447,567,500 | Flat, court colours |
| GROUND | 585,390,670,485 | Flat |
| A3 | centre 564,571, size 222 x 70, rotated 8 degrees | East end further north |
| A2 | 435,624,525,695 and 482,695,530,730 | Wide block plus the spine that meets A1 |
| FABLAB | 382,697,475,738 | |
| A1 | centre 464,781, size 245 x 75, rotated 8 degrees | East end further north |
| F | 755,625,840,757 | |
| EDC | 737,412,777,472 | |
| LAWN | 540,630,670,715 | Flat |
| GATE | 783,792,807,804 | Flat marker, approximate |

Boxes are trimmed so that no two places overlap, which avoids flicker where
faces would coincide. The frontend converts pixels to metres with the campus
centre (pixel 590,560) as the origin.
Each level is drawn 3.5 m tall. The satellite image itself is not stored in
the repository.

## Data model

New tables in the `campus` schema, readable by everyone:

- `buildings (code text primary key, name text, kind text, sort int)` where
  `kind` is `building`, `outdoor` or `unplaced`.
- `floors (building_code, level int, label text, departments text, primary key (building_code, level))`.
- `areas (id uuid primary key, building_code, level, name text, active boolean, unique (building_code, level, name))`
  with a foreign key to `floors`. Guards may insert and update; nobody deletes
  (an area is retired by setting `active = false`, so old reports keep it).

Changes to `campus.items`:

- Add `building_code` (nullable, references `buildings`), `floor_level`
  (nullable) and `area_id` (nullable, references `areas`).
- A foreign key on `(building_code, floor_level)` to `floors` guarantees the
  floor belongs to the building.
- `location` stays as a display label and is no longer written by clients. A
  trigger sets it from the place, for example `A2 building, 1st floor, Library`
  or `Basketball court`. Every screen that prints `item.location` keeps working.
- The 13-value check on `location` and `campus_private.campus_locations()` are removed.
- Insert and update grants swap `location` for the three new columns.

Rules enforced by the write trigger for inserts, and for updates that change the place:

- `building_code` is required.
- `floor_level` is required when the building's kind is `building`, and must be null otherwise.
- `area_id`, when given, must belong to that building and level and be active.

### Existing reports

Reports are real, so the migration only places a report when the old value is unambiguous:

| Old location | New place |
|---|---|
| Library | A2, level 1, area Library |
| Auditorium | F, level 0, area Main auditorium |
| Canteen, Canteen Area | CANTEEN, no floor (the canteen spans two floors) |
| Sports Ground, Sports Field | GROUND |
| Main Building, Labs, Computer Lab, Hostel, Parking, Parking Lot, Other | Not placed |

Not-placed reports keep `building_code` null and their old `location` text.
They are listed under "Not placed on the model" in the list view and counted
in a caption under the model. Legacy rows are exempt from the floor rule until
someone edits their place; the reporter or a guard can place them from the
normal edit form.

## Server functions

- `campus.campus_heat(report_type, status_filter, days)` replaces
  `map_summary`. It returns one row per `(building_code, floor_level, area_id)`
  with `total`, `lost` and `found`. It runs as the caller, like `map_summary`.
  `status_filter` accepts `OPEN`, `CLAIMED`, `RETURNED`, `ARCHIVED` or `ALL`.
- `guard_analytics` hot spots group by building name, with "Not placed" for null.
- `create_match_alerts` gives its small same-place bonus when both reports
  share a non-null `building_code`.

## Frontend

### Units

| Unit | Purpose | Depends on |
|---|---|---|
| `campus/geometry.ts` | Footprints and pixel-to-metre conversion | nothing |
| `campus/heat.ts` | Roll heat rows up to floor and building; map a count to a colour | nothing |
| `api/campus.ts` | Load structure, load heat, add/rename/retire areas | Supabase client |
| `components/campus/CampusScene.tsx` | The three.js scene: buildings, floors, outdoor places, camera | geometry, heat |
| `components/campus/CampusList.tsx` | Same data as an expandable list | heat |
| `components/campus/PlacePanel.tsx` | Areas and reports for the selected place | items API |
| `components/campus/CampusExplorer.tsx` | Holds the selection; lays out scene, list and panel | the three above |
| `components/campus/LocationPicker.tsx` | Building, floor, area fields for forms and filters | campus API |
| `components/guard/AreaEditor.tsx` | Guards manage areas per floor | campus API |

`CampusExplorer` takes `mode`, either `public` or `guard`, plus the heat
filters (report type, status, period). It loads the heat rows itself, so it
can show the retry state described under Error handling, and it applies the
same filters to the reports it lists. It is the only component the pages import.

### The model

- Built with three.js through React Three Fiber. The scene is a lazy-loaded
  chunk, fetched the first time a map is opened.
- Each building is one extruded slab per level, so a floor can be coloured and
  clicked on its own. Outdoor places are flat shapes. The basement of F is
  drawn below ground and shown when F is selected.
- Colour: one sequential scale from neutral (no reports) to hot, with a legend
  showing the numbers. In the campus view each building takes the colour of
  its total. When a building is selected, its floors separate vertically and
  each takes the colour of its own count; the other buildings fade.
- Controls: drag to rotate, scroll or pinch to zoom, a reset-view button.
  Each place carries a label with its name and count, so nothing depends on
  hovering. With reduced-motion set, floors separate without animation.
- If WebGL is unavailable or the chunk fails to load, the list view is shown
  alone with a short notice.

### The list view

Always present beside the model (below it on phones). Building, then floor,
then area, each with its count. Selecting in the list selects in the model
and the reverse. It is the accessible equivalent of the canvas and the
surface the end-to-end tests drive.

### Browse page (everyone)

- The "Campus map" tab shows `CampusExplorer` in `public` mode over open
  reports, following the lost/found filter.
- Selecting a floor or area lists its reports as the normal item cards.
- The location filter becomes a building dropdown.

### Report form

The single location dropdown becomes `LocationPicker`: building, then floor
(hidden for outdoor places), then an optional area. Editing a not-placed
report shows its old location text above the picker.

### Guard Insights

- `CampusExplorer` in `guard` mode replaces the Leaflet card. Filters: all,
  lost, found, returned, archived; last 30 days, 90 days, year, all time.
- The place panel lists every matching report with its status, linking to the report.
- `AreaEditor` sits below: pick a building and floor, then add, rename or retire areas.

### Chat assistant

`assistantParser` maps phrases to a place instead of one of 13 names, for
example "library" to A2 level 1 area Library, "gym" to F level -1, "a3 second
floor" to A3 level 2, "girls hostel" to GH. "Hostel" alone is ambiguous, so
the assistant asks which one. When a building needs a floor and none was
given, the assistant asks for it. The draft carries building, level and area
into the report form.

### Removed

`CampusHeatMap.tsx`, `map/campusMap.ts`, `map/leafletSetup.ts`, the
`CAMPUS_LOCATIONS` lists, and the packages `leaflet`, `leaflet.heat`,
`react-leaflet` and their type packages.

## Error handling

- Structure or heat fails to load: the explorer shows an inline error with a retry button; the rest of the page still works.
- Model chunk or WebGL fails: list view only, as above.
- A report save rejected by the place rules shows the database message in the form's error banner.
- Adding or renaming an area to a name already on that floor shows "That area already exists on this floor".

## Testing

- Database tests (`supabase/tests`): place rules on insert and update, the
  floor-belongs-to-building constraint, area permissions (guard yes, member
  no), `campus_heat` counts and filters, the generated `location` label, and
  the legacy mapping.
- Unit tests for the frontend campus modules (heat, selection, geometry).
  The frontend has no test runner today, so this adds Vitest. The chat
  helper's place matching is tested with `node:test` at the repo root.
- End-to-end: the map test is rewritten to file a report with the picker,
  open the campus tab, drill down through the list view and reach the item.
  The assistant test checks the new place wording and form prefill.
- Manual check of the 3D scene on a desktop and a phone, in light and dark themes.

## Rollout

The migration is additive and backfills in place, but the old frontend writes
`location` directly and would be rejected afterwards. The migration, the
assistant Edge Function and the frontend are therefore deployed together.
Nothing is applied to the live project without the owner's go-ahead.

## Out of scope

- Room shapes inside a floor. Areas are listed, not drawn.
- Editing buildings, floors or geometry in the app. Those change in code and a migration.
- Indoor navigation or directions.
- Parking.
