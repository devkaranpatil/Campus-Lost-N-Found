# Deploying Refound (Supabase)

> **The `20261224` migrations, the Edge Functions and the frontend must go out in one sitting.** The live frontend stops working as soon as the migrations run. Follow [Switching to college custody](#switching-to-college-custody).

The app is a static React build (`frontend/`) on top of Supabase: Postgres
with row-level security, Auth, Storage, Realtime and three Edge Functions.
Everything server-side lives in `supabase/`.

The app has its own Supabase project. Its data is in the `campus` schema, and
sign-ups from the app get a campus profile.

## 1. Database, storage and functions

Run from the repo root (CLI v3 targets the local stack unless you pass `--remote`):

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote          # migrations: schema, RLS, functions, bucket, cron job
npx supabase functions deploy assistant embed-item submit-request --remote
npx supabase db advisors --remote      # should report no errors
```

## 2. Dashboard settings (one time)

- **Data API > Exposed schemas**: add `campus`.
- **Authentication > URL configuration**: set the Site URL to the deployed
  frontend and add `https://<your-site>/**` to the redirect URLs. While the Site
  URL is `http://localhost:5173`, every emailed link opens localhost.
- **Authentication > Sign In / Providers > Email**: keep "Confirm email" on.
- **Authentication > Hooks > Before User Created**: Postgres function
  `campus_private.hook_before_user_created`. It covers the
  sign-up form and Google, Facebook and Apple.
  Limit campus sign-ups to your domain with
  `update campus_private.settings set value = '["pict.edu"]' where key = 'allowed_email_domains';`
- **Authentication > SMTP**: Supabase's built-in sender is heavily rate-limited;
  set a provider (e.g. Resend) before real students sign up.

- **Authentication > Emails**: the "Confirm sign up" and "Reset password" emails must hold
  a code (`{{ .Token }}`) for the popups in the app. The texts are in `supabase/templates/`
  and `config.toml` names them. Without the code, only the link in the email works.

- **Authentication > Sign In / Providers**: Google, Facebook and Apple, see below.

### Google, Facebook and Apple

All three buttons always show. Until a provider is switched on in Supabase, pressing its
button says it isn't ready yet. Every provider needs this callback address:

`https://<project-ref>.supabase.co/auth/v1/callback`

- **Google**: in [Google Auth Platform](https://console.cloud.google.com/auth/clients)
  (project `refound-519509`), fill in Branding, choose External, and publish the app.
  Then create a client of type Web application with the site as an authorised origin
  and the callback above. Put its ID and secret in Supabase.
- **Facebook**: create an app on [Meta for Developers](https://developers.facebook.com/apps/)
  with Facebook Login. Add the callback under Valid OAuth Redirect URIs, and add the
  `email` permission next to `public_profile`. Put the App ID and secret in Supabase.
- **Apple**: needs a paid Apple Developer account. Create an App ID, a Services ID with
  the callback, and a signing key. The secret made from the key **expires every 6
  months**; sign-in with Apple stops until you make a new one.

## 3. First principal

Sign up and confirm, then in the SQL editor:

```sql
update campus.profiles set role = 'PRINCIPAL' where email = 'you@pict.edu';
```

The principal then gives guards and admins their roles (Principal > People).

## 4. Frontend

Any static host (Vercel, Netlify, Render static site). On Vercel, set the
project's root directory to `frontend/`; `frontend/vercel.json` sets the build
and sends every route to `index.html`. Build with:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Serve `index.html` for every path (single-page app).

## Switching to college custody

This replaces the student-to-student app, and **there is no quick way back**. The
migrations drop the old access rules, close the old functions and lock the old
tables, so loading old rows into the new database does not bring the old app
back. Returning to it means restoring the whole Supabase project to a backup from
before step 3 (Dashboard > Database > Backups) and redeploying the old frontend.
Photos in Storage are not part of database backups. Check that such a backup
exists before you start; if your plan has none, try the switchover on a copy of the project first. For a
smaller fault, fix it with a new migration instead.

The matching threshold is 0.90, chosen on 2026-12-24 with `npm run tune:matching`.
The script scores every pair as same place and recent. Reports without those
boosts score up to 0.05 lower, so don't copy its suggested number directly.

1. Keep a copy of the campus records and of the old rules, for looking things up
   later (this is not a restore plan, see above):

   ```bash
   npx supabase db dump --remote --schema campus,campus_private -f campus-schema.sql
   npx supabase db dump --remote --data-only --schema campus,campus_private -f campus-data.sql
   ```

   The data file holds personal data, so keep both files out of Git.
2. Finish or reject accepted claims for items at the desk. The migration stops
   if any are left. To list them:

   ```sql
   select c.id, c.item_title, c.student_name
   from campus.claims c join campus.items i on i.id = c.item_id
   where c.status = 'ACCEPTED' and c.completed_at is null
     and i.custody = 'AT_DESK' and i.status <> 'RETURNED' and i.disposed_at is null;
   ```
3. `npx supabase db push --remote`. Items at the desk get a tag, and their
   finders a receipt. People with open old reports or claims get an alert. Old
   records become private and read-only, and old photos stop being public.
4. `npx supabase functions deploy assistant embed-item submit-request --remote`
5. Deploy the frontend (section 4). People with the app open must reload it.
6. Set the first principal (section 3). Everyone who was a guard still is, so
   the principal should review that list and appoint at least one admin.
7. An admin opens **Items**. This compares the moved items with new requests;
   wait until none say "Not matched yet". Then write each new tag on its item.
   Items that had no building show their old location; a guard can ask to
   correct it.
8. `npx supabase db advisors --remote` should report no errors. Then try one item
   from logging to handover with test accounts.

## Upgrading to Refound

One migration, `20261231100000_saved_contacts`, adds the table for a student's
saved roll and contact number. It only adds things, so the older frontend keeps
working after it runs. Push it before the new frontend goes out:

```bash
npx supabase db push --remote
npx supabase db advisors --remote      # should report no errors
```

If the new frontend is live first, everything else works, but **Settings >
Profile** can't load or save those two details until the migration has run.

The Edge Functions did not change. The sender name in `supabase/config.toml` is
for the local stack; on the hosted project, change it under **Authentication >
SMTP** if a provider is set up.

## Upgrading to social sign-in

One migration, `20270101090747_social_sign_in`, applies the college email rule to
Google, Facebook and Apple, and adds `campus.has_password()`. Push it before the new
frontend goes out. Without it the frontend still works, but asks everyone for a
current password, so people who only use Google can't set one or delete their account.

```bash
npx supabase db push --remote
npx supabase db advisors --remote      # should report no errors
```

The sign-up page looks up the part of the address after the @ on `dns.google` to see
whether it can receive email. Only the domain is sent.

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
npx supabase db advisors --remote      # should report no errors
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
floors are seeded by the first migration; admins add areas in the app
(Admin > Campus > Areas on each floor).

## Redis (Upstash)

The Edge Functions use an Upstash Redis database (`campusfind`, Mumbai) to
limit how often each person can fill in the Ask form, send requests and run
matching. Set the secrets once:

```bash
npx supabase secrets set --env-file supabase/functions/.env --remote
```

`supabase/functions/.env` (not committed) holds `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN`. Without them, or when Redis takes longer than
1.5 seconds, the functions still work without those limits. The database's own
limits on requests always apply.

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

- **Email and push delivery of alerts.** Nothing is sent yet. The push switches under Account are saved; the email ones are hidden. Alerts are created, shown in the app
  and pushed live over Realtime (plus desktop notifications while the app is
  open). Sending them by email or Web Push needs a dispatcher Edge Function.
