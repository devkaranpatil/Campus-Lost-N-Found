# Campus Lost & Found
React + TypeScript + Vite + Tailwind frontend in `frontend/`, on Supabase (Postgres with RLS, Auth, Storage, Realtime, Edge Functions) in `supabase/`. The older Express + MongoDB version is only in Git history; a leftover `backend/` folder is its build output and is not part of the app. Architecture: `README.md`; deployment: `DEPLOY.md`.

## Commands
- In `frontend/`: `npm run dev`, `npm test`, `npm run lint` (oxlint), `npm run build` (this also typechecks)
- In the root: `npm run db:start`, `npm run db:stop`, `npm run functions:serve`
- In the root: `npm run test:unit` (Edge Function helpers), `npm run test:db` (rules and RLS)
- In `e2e/`: `npm test` (Playwright)
- `test:db` and `e2e` need the local Supabase stack, so run `npm run db:start` first (needs Docker).

## Conventions
- Data access goes through `frontend/src/api/`, one module per area. Pages don't call Supabase directly.
- Business rules live in SQL functions and RLS policies. Change them with a new migration and a test in `supabase/tests/`.
- `npm run db:reset` wipes the local database. Ask first.
