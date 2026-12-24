# Deploying Campus Lost & Found (Supabase)

> **Do not push the `20261224` migrations yet.** They rename the staff roles the live app relies on. They go out together with the new frontend at the end of phase 4.

The app is a static React build (`frontend/`) on top of Supabase: Postgres
with row-level security, Auth, Storage, Realtime and two Edge Functions.
Everything server-side lives in `supabase/`.

This project shares its Supabase project (and therefore its user logins)
with another app. Campus data is kept in its own `campus` schema; campus
sign-ups get a profile, and existing users join the first time they sign in.

## 1. Database, storage and functions

Run from the repo root (CLI v3 targets the local stack unless you pass `--remote`):

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote          # migrations: schema, RLS, functions, bucket, cron job
npx supabase functions deploy assistant embed-item --remote
npx supabase db advisors --remote      # should report nothing
```

## 2. Dashboard settings (one time)

- **Data API > Exposed schemas**: add `campus`.
- **Authentication > URL configuration**: set the Site URL to the deployed
  frontend and add `https://<your-site>/**` to the redirect URLs.
- **Authentication > Sign In / Providers > Email**: keep "Confirm email" on.
- **Authentication > Hooks > Before User Created**: Postgres function
  `campus_private.hook_before_user_created`. It only affects campus sign-ups.
  Limit campus sign-ups to your domain with
  `update campus_private.settings set value = '["pict.edu"]' where key = 'allowed_email_domains';`
- **Authentication > SMTP**: Supabase's built-in sender is heavily rate-limited;
  set a provider (e.g. Resend) before real students sign up.

## 3. First guard

Sign up and confirm, then in the SQL editor:

```sql
update campus.profiles set role = 'ADMIN' where email = 'you@pict.edu';
```

After that, guards promote others from the People tab.

## 4. Frontend

Any static host (Vercel, Netlify, Render static site). On Vercel, set the
project's root directory to `frontend/`; `frontend/vercel.json` sets the build
and sends every route to `index.html`. Build with:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Serve `index.html` for every path (single-page app).

## Upgrading to the 3D campus model

Three migrations (`20261110100000` to `20261110102000`) add buildings, floors
and areas, give each report a building and floor, and replace the old map
function. After they run, the old frontend's report form is rejected by the
database, so do these steps in one sitting.

The hosted project already has those three. A fourth,
`20261111120000_revoke_private_campus_functions`, closes execute on the private
campus functions (they were applied before their revoke lines were added);
`db push` applies only what is missing, so it is safe to run as below.

First, save a copy of every report's location. The push rewrites `location` on
the reports it places, and there is no down migration. In the SQL editor, run
this and download the result as CSV:

```sql
select id, location from campus.items;
```

Then push, deploy and check:

```bash
npx supabase db push --remote
npx supabase functions deploy assistant --remote
# then deploy the frontend (section 4)
npx supabase db advisors --remote      # should report nothing
```

People who already have the app open must reload it. Until they do, the old
report form fails with a permission error.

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

## Redis (Upstash)

The Edge Functions use an Upstash Redis database (`campusfind`, Mumbai) to
rate-limit the chat helper (20/min per visitor) and matching (30/min per
user), and to cache chat embeddings for a day. Set the secrets once:

```bash
npx supabase secrets set --env-file supabase/functions/.env --remote
```

`supabase/functions/.env` (not committed) holds `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN`. Without them the functions still work, with no
limits or caching.

## Connection pooling

Nothing in the app holds database connections: the frontend and Edge
Functions use Supabase's HTTP APIs (PostgREST, Auth, Storage, Realtime), which
pool internally. Anything that connects to Postgres directly (scripts,
serverless jobs) should use the Supavisor pooler, not port 5432:

- Transaction mode (serverless, short queries): `...pooler.supabase.com:6543`
- Session mode (long-lived servers, prepared statements): `...pooler.supabase.com:5432`

Copy both from Project Settings > Database > Connection string. Production
pool settings: 15 connections per user/database pair, 200 clients max
(`[db.pooler]` in `supabase/config.toml`).

## Not yet on the Supabase version

- **Email and push delivery of alerts.** Alerts are created, shown in the app
  and pushed live over Realtime (plus desktop notifications while the app is
  open). Sending them by email or Web Push needs a dispatcher Edge Function.
