# Campus Lost & Found

React + TypeScript frontend on Supabase (Postgres with row-level security, Auth,
Storage, Realtime, Edge Functions, pgvector).

## Structure

```
supabase/
├── migrations/      campus schema, RLS + grants, rules as SQL functions, storage, pg_cron
├── functions/       Edge Functions: assistant (chat), embed-item (meaning vectors + match alerts)
├── tests/           rule and RLS tests against the local stack (npm run test:db)
└── seed.sql         local-only demo guard (guard@pict.edu / pict123)

frontend/src/
├── api/             Supabase client + one module per area (maps rows to app types)
├── pages/           one component per route
├── components/      common/, items/, layout/, claims/, guard/, campus/, assistant/
├── context/ + hooks/  auth (Supabase Auth), theme, live alerts (Realtime)
├── campus/          3D campus model logic: building shapes (geometry.ts), heat, selection
└── types/           shared TypeScript types

e2e/                 Playwright browser tests against the local stack
```

The previous Express + MongoDB version is on the `master` branch.

## Features

- **Accounts** (Supabase Auth): sign-up with email confirmation, password
  reset, change password, alert preferences, data export, and leaving
  CampusFind. Optional campus-domain sign-ups via a sign-up hook.
- **Reports**: up to 4 photos (or the phone camera), stored in Supabase
  Storage; found reports can carry an ownership question whose answer only
  the finder and guards can read.
- **AI matching (free, no API key)**: every report gets a meaning vector from
  Supabase's built-in gte-small model; lost and found reports that mean the
  same thing ("AirPods" / "white earbuds case") trigger match alerts.
- **Chat helper**: describe an item in plain words; it picks out type,
  category, place and date and searches open reports by meaning, then can
  pre-fill a report.
- **Claims**: alerts both ways, a private message thread per claim, and a
  6-character pickup code (with QR) checked at handover. Accepting is atomic.
- **Campus model**: a 3D model of the PICT campus coloured by report count.
  Pick a building, a floor and an area to see what was lost or found there.
  Reports record building + floor (and an optional area).
- **Guard desk**: desk intake, pickup by code or camera QR scan, unclaimed
  items (donate/dispose), People (roles, suspensions, history), insights on
  the campus model across all reports, an editor for the areas on each
  floor, and an activity log.
- **Expiry**: hourly pg_cron job reminds, then archives inactive reports.
- **Live alerts**: Supabase Realtime, desktop notifications, installable app.

## Setup

Needs Node 24 and Docker.

```bash
npm install                 # repo tooling (Supabase CLI)
npm run db:start            # local Supabase on ports 553xx (first run downloads images)
cd frontend
npm install
# frontend/.env.local:
#   VITE_SUPABASE_URL=http://127.0.0.1:55321
#   VITE_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY from `npx supabase status`>
npm run dev                 # http://localhost:5173
```

Local auth emails (confirmation, password reset) land in Mailpit at
http://127.0.0.1:55324 while `supabase/.env` has `CAMPUS_SMTP_ENABLED=false` (copy `supabase/.env.example`; Redis keys go in `supabase/functions/.env`, see `supabase/functions/.env.example`)
(required for `npm test` in `e2e/`). Set it to `true` with a `RESEND_API_KEY` to
send real email through Resend instead, then `supabase stop && supabase start`. The demo guard is guard@pict.edu / pict123 (local only).

## Guard access

Make the first guard in SQL (`update campus.profiles set role = 'ADMIN' where email = ...`);
after that guards promote others from the People tab. Guard sign-in is the
"Are you a guard?" option on the login page.

## Testing

Start the local stack first (`npm run db:start`).

```bash
npm run test:unit           # chat helper place parsing (repo root, no database)
npm run test:db             # RLS and rule tests (repo root)
cd e2e && npm install && npx playwright install chromium && npm test
cd frontend && npm test && npm run lint && npm run build
```

CI (`.github/workflows/ci.yml`) runs the stack, advisors and all tests on every push.

## Deploying

See [DEPLOY.md](DEPLOY.md).

## Security notes

- Every campus table has row-level security and explicit grants; status,
  custody and role columns can only change through checked SQL functions.
- Ownership answers and pickup codes live in separate tables only their
  owners (and guards) can read.
- Auth is shared with another app in this Supabase project, so suspension
  and leaving only affect campus data, never the shared login.
