# Campus Lost & Found

React + TypeScript frontend, Express + TypeScript backend, MongoDB.

## Structure

```
backend/src/
├── app.ts, server.ts   Express app and startup (env check, DB, dev guard seed)
├── config/             env validation, allowed origins, DB connection
├── routes/             URL → controller wiring, auth guards
├── controllers/        request handlers (auth, items, claims + messages, admin desk,
│                       moderation, notifications)
├── services/           image storage + photo hashing, matching, alerts + live stream,
│                       email, expiry sweep, analytics, audit log, auth tokens
├── models/             Mongoose schemas
├── validators/         request-body validation
├── middleware/         auth, uploads, errors, rate limit / origin check
├── utils/              AppError, JWT helpers, permissions, dev guard seed
└── scripts/            CLI tools (make-admin)
backend/tests/          node:test suites (unit, HTTP, DB flows)
e2e/                    Playwright browser tests (own API + frontend + test DB)

frontend/src/
├── api/                axios client + one module per backend resource
├── pages/              one component per route
├── components/         common/, items/, layout/, claims/, guard/
├── context/ + hooks/   auth, theme and live-notification providers and their hooks
├── routes/             ProtectedRoute / AdminRoute guards
├── types/              shared TypeScript types
└── utils/
```

## Features

- **Accounts**: email verification (unverified students can browse but not post),
  password reset by email, optional campus-domain sign-up (`ALLOWED_EMAIL_DOMAINS`).
- **Reports**: up to 4 photos each (or take one with the phone camera); found
  reports can carry an ownership question whose answer only the finder and
  guards see.
- **Matching**: lost and found reports are matched both ways using synonyms
  ("AirPods" = "earbuds") and photo similarity.
- **Claims**: the finder is alerted to new claims; claimants are alerted to
  decisions. Each claim has a private message thread. An accepted claim gets a
  6-character pickup code (with QR) that the finder or guard enters at handover.
- **Guard desk**: record found items handed in at the desk, look up pickup
  codes, donate/dispose of unclaimed items, insights (return rate, median days
  to return, hot spots, weekly volume) and an activity log of who did what.
- **Expiry**: open reports with no activity for `REPORT_TTL_DAYS` (60) are
  archived, with a reminder `REPORT_REMINDER_DAYS` (7) before; owners can keep
  them open or reopen them.
- **Accounts**: edit your name, change your password (other devices signed out),
  choose which alerts are emailed or pushed, download your data, delete your
  account (reports removed, past claims anonymised).
- **Guard tools**: a People tab to search accounts, see a student's claim and
  report history, promote or demote guards, and suspend or reinstate students
  (suspension signs them out and withdraws pending claims). Students can have
  at most `MAX_PENDING_CLAIMS` (3) open claims and `MAX_DAILY_CLAIMS` (10) per day.
  The pickup desk can scan the student's QR code with the device camera.
- **Push notifications**: alerts reach a phone or desktop even when the app is
  closed, once a student turns them on in Account. Needs VAPID keys: run
  `npm run vapid` in `backend` and paste the output into `backend/.env`.
- **Campus map**: Browse has a map view (OpenStreetMap) with a heat map of
  open reports; clicking a spot filters the list. Guards get a heat map with
  lost/found/returned and time-period filters under Insights. Building
  positions are estimates - edit `frontend/src/map/campusMap.ts`.
- **Chat helper**: students describe an item in plain words; a keyword parser
  picks out type, category, place and date, shows matching reports and can
  pre-fill a new report. No AI service.
- **Live alerts**: alerts and messages arrive instantly (Server-Sent Events),
  optional desktop notifications, and the app is installable (PWA) with an
  offline shell.

Without SMTP settings, emails (verification, reset, alerts) are printed to the
backend console in development, so the links still work locally.

## Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env   # then fill in MONGO_URI, JWT_SECRET, etc.
npm run dev
```

Runs on `http://localhost:5000`. Health check: `http://localhost:5000/api/health`.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Runs on `http://localhost:5173`.

## Local development services

The frontend calls `http://localhost:5000/api`, MongoDB uses
`mongodb://127.0.0.1:27017/campus-lost-found`, and uploaded images are stored
locally in `backend/uploads`. Start a local MongoDB server before starting the
backend. Restart both dev servers after changing `.env` files.

## Guard access

Every new account is a `USER`. Guard accounts use the protected `ADMIN` role
internally. To grant local guard access, register the account first, then run
this from `backend`:

```bash
npm run make-admin -- your-email@example.com
```

Sign out and back in after the role is changed. On the login page, select
**Are you a guard?** to use Guard Login. Guard users can access
`http://localhost:5173/admin`; the client route and every `/api/admin/*`
endpoint reject non-admin users.

For local development, the backend creates a demo guard account on startup:
`guard@pict.edu` / `pict123`. It is created only when `NODE_ENV=development`,
and the Login page prefills it only in dev builds (`npm run dev`).

## Match alerts and email notifications

When a new **found** report shares a category and meaningful title/description
keywords with an open **lost** report, the lost-report owner receives an in-app
alert under **Alerts**. Duplicate alerts for the same pair of reports are
prevented automatically.

Email alerts are optional. Copy the SMTP variables from `backend/.env.example`
into `backend/.env` and provide your mail provider's SMTP host, port, user,
password, and sender address. If SMTP is not configured or an email cannot be
delivered, the in-app alert still remains available to the user.

## Testing

From `backend`:

```bash
npm test          # unit + HTTP tests, no database needed
npm run test:db   # end-to-end flows against a throwaway MongoDB database
npm run typecheck
```

`test:db` uses `MONGO_URI_TEST` (default `mongodb://127.0.0.1:27017/clf-flows-test`),
refuses to run unless the database name contains `test`, and drops it afterwards.

From `frontend`: `npm run lint` and `npm run build`.

Browser tests (Playwright) start their own API and frontend against a
throwaway database (`E2E_MONGO_URI`, default `clf-e2e-test`, dropped after):

```bash
cd e2e
npm install
npx playwright install chromium   # first time only
npm test                          # or npm run test:headed to watch
```

CI (`.github/workflows/ci.yml`) runs all of the above on every push.

## Deploying

See [DEPLOY.md](DEPLOY.md): MongoDB Atlas, Cloudinary for photos, SMTP, and a
Render blueprint (`render.yaml`).

## Security notes

- Login and register are rate limited per IP (20 attempts / 15 min). Behind a
  reverse proxy, set `TRUST_PROXY=1` so the limiter sees real client IPs.
- Logging out revokes every token issued to that account (all devices).
- Anonymous visitors don't see reporters' emails; claimant and return details
  are visible only to the report owner and guards.
- Uploads are checked by file content (JPEG, PNG, WebP or GIF only).
