# Deploying Campus Lost & Found (Supabase)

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

Any static host (Vercel, Netlify, Render static site). Build with:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Serve `index.html` for every path (single-page app).

## Not yet on the Supabase version

- **Email and push delivery of alerts.** Alerts are created, shown in the app
  and pushed live over Realtime (plus desktop notifications while the app is
  open). Sending them by email or Web Push needs a dispatcher Edge Function.
