# Campus Lost & Found

> **This is a prototype.** The people, items and requests on the
> [live site](https://campus-lost-n-found-nu.vercel.app) are mock data for
> testing. It is not in use by the college.

The college holds every found item. A guard logs it at the desk, a student asks
for what they lost, an admin checks who owns it, and the guard hands it over.
Students never see items or each other's requests.

React + TypeScript frontend on Supabase (Postgres with row-level security, Auth,
Storage, Realtime, Edge Functions, pgvector).

## Roles

| Role | Page | Does |
|---|---|---|
| Student | `/requests` | Asks about a lost item, answers the verification questions, collects with a code, appeals once |
| Guard | `/desk` | Logs items with photos, gives the finder a receipt, hands items over, asks for corrections |
| College admin | `/admin` | Reviews requests, corrections, stock counts, disposals and students; edits campus areas |
| Principal | `/principal` | Decides high-value, disputed and appealed cases, approves disposals, reads the log and red flags, manages staff |

The database enforces every rule. The person who approves a release can't be
the one who logged the item, and every decision needs a written reason.

## Mock accounts

The local database starts with an account for every role. The password for all
of them is `pict123`, and they exist only on your machine.

| Role | Email |
|---|---|
| Principal | `principal@pict.edu` |
| College admin | `admin@pict.edu` |
| Guard | `guard@pict.edu`, `guard2@pict.edu` |
| Student | `asha@pict.edu`, `rohan@pict.edu`, `priya@pict.edu` |

The live site has the same roles under `@campus-mock.example`, with sample items
and requests at each stage. Those passwords are not kept in this repository; ask
the maintainer.

### Try the workflow

Use a separate browser profile for each person, so they can stay signed in.

1. **Guard** logs a found item with a photo under Log item. Electronics and
   wallets count as high value.
2. **Student** asks for it at `/requests` in their own words, then answers the
   questions.
3. **Admin** opens the case at `/admin` and approves or rejects it, with a reason.
4. **Principal** decides at `/principal` if the item is high value, if two
   students ask for the same item, if the admin escalates it, or if a student
   appeals a rejection.
5. **Student** gets a pickup code once the request is approved.
6. **Guard** enters the item tag and code under Hand over, checks the college ID
   and gives the item back.

Everything done on the live site stays in its permanent log, mock or not.

## Structure

```
supabase/
├── migrations/      campus schema, RLS + grants, rules as SQL functions, storage, pg_cron
├── functions/       Edge Functions: submit-request, embed-item (matching), assistant (chat helper)
├── tests/           rule, RLS and switchover tests against the local stack; matching/ tunes the threshold
└── seed.sql         local-only mock accounts for every role (see Mock accounts)

frontend/src/
├── api/             Supabase client + one module per area
├── pages/           one component per route
├── components/      common/, desk/, review/, oversight/, requests/, campus/, assistant/, layout/, home/
├── custody/         role routing, wording for each state, CSV export, photo resizing
├── context/ + hooks/  auth (Supabase Auth), theme, live alerts (Realtime)
├── campus/          3D campus model logic: building shapes (geometry.ts), heat, selection
└── types/           shared TypeScript types

e2e/                 Playwright browser tests against the local stack
```

## Features

- **Requests**: a student describes what they lost. If something similar is at
  the desk, verification questions start; if not, the request closes and
  reopens by itself when a matching item arrives (for 60 days).
- **Matching (free, no API key)**: items and requests get a meaning vector from
  Supabase's built-in gte-small model, so "AirPods" matches "white earbuds
  case". It only decides whether questions start. People decide ownership.
- **Handover**: the student shows a 6-character code (or QR) and college ID.
  Five wrong codes lock the release until an admin issues a new code.
- **Finder receipts**: anyone can check a receipt code at `/receipt`.
- **Permanent log**: every action is recorded with who, when and why. Entries
  are chained by hash, so a change shows up when the principal checks the log.
- **Stock counts, disposals and red flags** for missing items and odd patterns.
- **Campus model**: a 3D model of PICT coloured by lost requests and found
  items, for admins and the principal.
- **Chat helper**: turns plain words into a filled-in Ask form.
- **Live alerts**: Supabase Realtime, desktop notifications, installable app.
- **Earlier reports**: records from the older student-to-student version stay
  readable at `/earlier` for the people involved, admins and the principal.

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
send real email through Resend instead, then `supabase stop && supabase start`. The mock accounts in `supabase/seed.sql` exist only locally.

## Staff access

Everyone signs in on the same page. Set the first principal in SQL
(`update campus.profiles set role = 'PRINCIPAL' where email = ...`). The
principal then gives guards and admins their roles under People.

## Testing

Start the local stack first (`npm run db:start`).

```bash
npm run test:unit           # chat helper place parsing (repo root, no database)
npm run test:db             # RLS, rule, switchover and Edge Function tests (repo root)
cd e2e && npm install && npx playwright install chromium && npm test
cd frontend && npm test && npm run lint && npm run build
```

`npm run tune:matching` scores labelled pairs to choose the matching threshold. It
runs the model many times, so it is not part of the normal tests.

CI (`.github/workflows/ci.yml`) runs the stack, advisors and all tests on every push.

## Deploying

See [DEPLOY.md](DEPLOY.md).

## Security notes

- Every campus table has row-level security and explicit grants. Clients can't
  write to custody tables; all changes go through checked SQL functions.
- Item details, photos, staff notes and match results never reach a student
  before approval. Staff can't read pickup codes.
- Photos are in private buckets and shown through links that expire.
- Auth is shared with another app in this Supabase project, so suspension
  and leaving only affect campus data, never the shared login.
