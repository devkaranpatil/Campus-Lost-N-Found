# Campus Lost & Found

Phase 1 scaffold: React + TypeScript frontend, Express + TypeScript backend, MongoDB connection.

## Structure

```
campus-lost-found/
├── backend/     Express + TypeScript API
└── frontend/    React + TypeScript (Vite)
```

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
`guard@pict.edu` / `pict123`. This account is never created in production.

## Match alerts and email notifications

When a new **found** report shares a category and meaningful title/description
keywords with an open **lost** report, the lost-report owner receives an in-app
alert under **Alerts**. Duplicate alerts for the same pair of reports are
prevented automatically.

Email alerts are optional. Copy the SMTP variables from `backend/.env.example`
into `backend/.env` and provide your mail provider's SMTP host, port, user,
password, and sender address. If SMTP is not configured or an email cannot be
delivered, the in-app alert still remains available to the user.

## Phase 1 Verification Checklist

- [ ] `cd backend && npm run dev` logs `MongoDB connected: ...` and `Server running on port 5000`
- [ ] Visiting `http://localhost:5000/api/health` in a browser returns a JSON status message
- [ ] `cd frontend && npm run dev` starts without errors
- [ ] Visiting `http://localhost:5173` shows the "Campus Lost & Found" page with a **green "connected"** badge (proves frontend → backend → CORS all work)
- [ ] Stopping the backend and refreshing the frontend shows a **red "error"** badge (proves error handling works, not just the happy path)

Once all boxes are checked, we're ready for Phase 2 (Authentication).
