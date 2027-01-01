<div align="center">

# Refound

**Lost something on campus? Let's get it back.**

A lost and found for college campuses where the college keeps the item, matching
works by meaning, and nobody collects anything without proving it is theirs.

### [Open the live demo](https://campus-lost-n-found-nu.vercel.app)

[Demo script](#demo-script) · [How it works](#how-it-works) · [What makes it different](#what-makes-it-different) · [Run it locally](#run-it-locally)

![Refound home page](docs/screenshots/home.png)

</div>

> [!NOTE]
> **This is a prototype.** It is modelled on the PICT campus but the college does
> not use it. The people, items and requests on the live site are mock data.

## The problem

Campus lost and found usually runs on group chats and a drawer at the guard's
desk. Posting "found: black wallet" invites anyone to claim it. Keeping quiet
means the owner never finds out. And once an item is handed over, there is no
record of who took it or why.

## The idea

The guard logs each found item, and **students never see the list**. A student
describes what they lost in their own words. If something similar is at the
desk, the app asks questions only the owner could answer. A person checks the
answers, and the student collects with a one-time code and their college ID.

| The student proves it is theirs | Gets a one-time pickup code | The guard checks it and hands over |
|:---:|:---:|:---:|
| ![Verification questions on a phone](docs/screenshots/student-questions.png) | ![Pickup code and QR on a phone](docs/screenshots/student-code.png) | ![Guard handover screen on a phone](docs/screenshots/guard-handover.png) |

## How it works

```mermaid
flowchart LR
    A[Guard logs<br/>a found item] --> M{Similar in<br/>meaning?}
    B[Student describes<br/>a lost item] --> M
    M -- not yet --> W[Keeps looking<br/>for 60 days]
    W --> M
    M -- yes --> Q[Verification<br/>questions]
    Q --> R[Admin reviews]
    R -- high value,<br/>disputed or escalated --> P[Principal decides]
    R -- approved --> C[One-time<br/>pickup code]
    P -- approved --> C
    C --> H[Guard checks ID<br/>and hands over]
```

A rejected student can appeal once to the principal.

## What makes it different

- **Matches by meaning, with no paid AI.** "AirPods" finds "white wireless
  earbuds". Supabase's built-in gte-small model does this without an API key.
- **AI never decides who owns something.** A match only starts the questions.
  People make every decision, with a written reason.
- **Nothing leaks.** The student isn't shown the item, its photos or the match
  before approval, so they can't copy the answers.
- **No one person can release an item.** Whoever logged it can't approve it, and
  the database enforces that, not only the screens.
- **A log that shows tampering.** Every action is chained by hash, and the
  principal can check the chain and export it.
- **A 3D campus heat map** shows where things are lost and found.

| Admin: compare the answers with the item | Principal: the permanent log |
|:---:|:---:|
| ![Admin case page](docs/screenshots/admin-case.png) | ![Principal log page](docs/screenshots/principal-log.png) |

![3D campus heat map](docs/screenshots/campus.png)

Also included: finder receipts anyone can check at `/receipt`, an Ask form that
fills itself in from a plain sentence, a "Did you mean Calculator?" hint when an
item's name is misspelt, live alerts, stock counts, disposals,
red flags for odd patterns, dark mode and an installable app.

## Finding your way around

- The **left panel** lists every page for your role. On a phone, the main pages
  are in the bottom bar and the rest are under **More**.
- The **home page** keeps its own header. When you are signed in, your account
  menu and a link to your pages replace **Sign in**.
- Staff open an **item** to see its details and actions, such as asking for a
  correction or changing whether it is high value.
- **Settings** opens from your name at the bottom of the panel or in the header: profile,
  security, notifications, appearance (theme, text size, less motion), privacy
  and data, and help. Staff also see the college's rules.
- Students can save their roll and contact number there, and new requests fill
  them in.

## Demo script

Sign in as each person in a separate browser profile, so all four stay signed in.

1. **Guard:** open **Log item** and log white earbuds under Electronics, with a
   photo and a mark only the owner would know.
2. **Student:** ask for "AirPods", with the same building and floor. The questions
   start. Answer them.
3. **Admin:** open the case, compare the answers with the hidden mark, and approve
   with a reason.
4. **Principal:** electronics count as high value, so the case comes here too.
   Approve it.
5. **Student:** the pickup code and QR are now on the request.
6. **Guard:** under **Hand over**, enter the tag and code, check the ID and hand
   the item over.
7. **Principal:** open **Log** and press **Check the log**. Every step is there.

### Demo accounts

| Role | Local email | Page |
|---|---|---|
| Student | `asha@pict.edu`, `rohan@pict.edu`, `priya@pict.edu` | `/requests` |
| Guard | `guard@pict.edu`, `guard2@pict.edu` | `/desk` |
| College admin | `admin@pict.edu` | `/admin` |
| Principal | `principal@pict.edu` | `/principal` |

The password for all of them is `pict123`, and they exist only in a local
database. The live site has the same roles under `@campus-mock.example`; ask the
maintainer for those passwords. Everything done on the live site stays in its
permanent log.

## Tech

| Part | Built with |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Motion, three.js |
| Backend | Supabase: Postgres with row-level security, Auth, Storage, Realtime, Edge Functions |
| Matching | gte-small embeddings and pgvector |
| Rate limits | Upstash Redis (optional) |
| Hosting and CI | Vercel, GitHub Actions |
| Tests | Vitest, Node test runner, Playwright |

```mermaid
flowchart LR
    U[React app<br/>on Vercel] -->|SQL functions, RLS| D[(Postgres<br/>+ pgvector)]
    U --> F[Edge Functions<br/>matching, form filling]
    F --> D
    F -.-> X[(Upstash Redis)]
    U --> S[Private photo<br/>storage]
    D -->|Realtime| U
```

## Run it locally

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

Sign in with a [demo account](#demo-accounts).

Local auth emails (confirmation, password reset) land in Mailpit at
http://127.0.0.1:55324 while `supabase/.env` has `CAMPUS_SMTP_ENABLED=false` (copy
`supabase/.env.example`). The browser tests need this. To send real email through
Resend, set it to `true` with a `RESEND_API_KEY` and restart the stack. Redis keys
are optional and go in `supabase/functions/.env` (see
`supabase/functions/.env.example`).

## Project structure

```
supabase/
├── migrations/      campus schema, RLS + grants, rules as SQL functions, storage, pg_cron
├── functions/       Edge Functions: submit-request, embed-item (matching), assistant (fills in the Ask form)
├── tests/           rule, RLS and switchover tests against the local stack; matching/ tunes the threshold
└── seed.sql         local-only mock accounts for every role (see Demo accounts)

frontend/src/
├── api/             Supabase client + one module per area
├── pages/           one component per route
├── components/      common/, desk/, review/, oversight/, requests/, campus/, settings/, layout/, home/
├── custody/         role routing, the pages in each role's panel, wording for each state, CSV export, photo resizing
├── context/ + hooks/  auth (Supabase Auth), theme, live alerts (Realtime)
├── campus/          3D campus model logic: building shapes (geometry.ts), heat, selection
└── types/           shared TypeScript types

e2e/                 Playwright browser tests against the local stack
```

## Staff access

Everyone signs in on the same page. Set the first principal in SQL
(`update campus.profiles set role = 'PRINCIPAL' where email = ...`). The
principal then gives guards and admins their roles under People.

## Testing

Start the local stack first (`npm run db:start`).

```bash
npm run test:unit           # Ask form place parsing (repo root, no database)
npm run test:db             # RLS, rule, switchover and Edge Function tests (repo root)
cd e2e && npm install && npx playwright install chromium && npm test
cd frontend && npm test && npm run lint && npm run build
```

`npm run tune:matching` scores labelled pairs to choose the matching threshold. It
runs the model many times, so it is not part of the normal tests.

CI (`.github/workflows/ci.yml`) runs the stack, advisors and all tests on every push.

## Deploying

See [DEPLOY.md](DEPLOY.md).

## Prototype limits and next steps

- Alerts appear in the app only. Email and push are not sent yet.
- The matching threshold (0.90) was tuned on made-up pairs and needs checking
  against real reports.
- Misspelt requests usually still match, but a misspelt name with a vague
  description can be missed. The spelling hint covers common English item names
  only, not local names such as "chhatri".
- There are no automatic backups of the live database yet.
- Before real use, a real principal must be appointed and the mock data removed.

## Security notes

- Every campus table has row-level security and explicit grants. Clients can't
  write to custody tables; all changes go through checked SQL functions.
- Item details, photos, staff notes and match results never reach a student
  before approval.
- Staff can't read pickup codes. Five wrong codes lock the release until an admin
  issues a new one.
- Photos are in private buckets and shown through links that expire.
- A student's saved roll and contact number are readable only by them. The college
  sees the copy sent with each request.
- Deleting an account also deletes the Supabase login and its email address. It waits
  until 7 days after the last request, so signing up again can't reset the weekly limit.
  Suspending keeps the login, but it no longer opens any campus records.

## Licence

[MIT](LICENSE). You may use, change and share this code if you keep the copyright
notice.
