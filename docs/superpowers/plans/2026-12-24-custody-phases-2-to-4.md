# Custody Phases 2 to 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give students, guards, admins and the principal their screens on top of the phase 1 rules, then retire the student-to-student app.

**Architecture:** Two migrations. The first adds the reading functions the screens need. The second is the switchover: it moves items at the desk, closes the old tables and tells people. The frontend keeps one API module per area; each role gets its own route and small components.

**Tech Stack:** Postgres 17 (Supabase CLI 3.0.0), Deno Edge Functions with gte-small, React 19, React Router 7, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-administration-custody-design.md`

## Global Constraints

- Branch `college-custody`. Nothing here touches the hosted project: no `--remote`, no `db push`, no push to `master`.
- Local data stays: `npx supabase migration up`, never `db:reset`.
- Pages never call Supabase directly. Rules live in SQL.
- Students never receive anything about an item before approval, in any response.
- Every staff decision collects a written reason of 5 to 300 characters.
- No Claude attribution in commits.

## Decisions (made for the owner, who asked not to be consulted)

1. One plan for three phases, because the old screens and the new ones cannot both be reachable.
2. The switchover logic is a private function, `campus_private.run_switchover()`, so it can be tested on sample old data in a transaction that is rolled back.
3. Archived or claimed items that are physically at the desk move too, not only open ones. Otherwise they would be in the college's hands with no record.
4. Old write functions lose their grants but are not dropped, as the spec says. The old tables stay.
5. People can still read their old reports and claims, at `/earlier`. Admins and the principal can read all of them.
6. Leaving still deletes a person's old photos, except photos of an item the college now holds.
7. An admin is told when the student asking is the person who handed the item in.
8. The matching threshold stays at 0.83. The labelled pairs and the tuning script are written, but the full run is left to the owner: this machine is shared and must not run model evaluations today.
9. Item embedding is retried before a new request is matched, so an unmatched item is not missed.
10. `/dashboard` stays as a redirect to the right home page, because old alerts and bookmarks point at it.

## Review Focus

1. Any response a student can get that reveals an item before approval (chat helper, `my_request`, Realtime, old tables, photos).
2. Old functions, tables and the old photo bucket still reachable after the switchover.
3. A double click or two staff acting at once: the second gets a clear message and the screen refreshes.
4. A failed upload or a failed matching service while a guard logs an item: the item must still be logged once.
5. A guard on a phone: every desk action works at 375 px wide.

## Phase 2: student flow

### Task 1: Reading functions
- [ ] Failing tests in `supabase/tests/screens.test.ts`: `my_receipts`, richer `open_case`, `items_waiting_for_match`, `list_users` and `user_history` by requests, `desk_heat`, `custody_insights`, `trace_item`, named `red_flags`, `desk_settings`; each refused for the wrong roles
- [ ] Migration `20261224108000_screens.sql`

### Task 2: Edge Functions
- [ ] Failing tests: submitting by HTTP, different words match, unrelated does not, staff and signed-out callers refused, `embed-item` for staff only, chat helper signed in only and never returns items
- [ ] `submit-request` (new), `embed-item` and `assistant` (changed), shared `deskEmbedding.ts`
- [ ] `supabase/tests/matching/pairs.ts` (40+ pairs with near misses) and `tune.ts`

### Task 3: Student screens
- [ ] Failing unit tests: role routing (`roles.test.ts`) and what each state shows (`requestState.test.ts`)
- [ ] `/ask`, `/requests`, `/requests/:id`, `/receipts`, `/receipt`, chat helper, home page

## Phase 3: staff dashboards

### Task 4: Guard desk `/desk`: log, hand over, held items, my corrections
### Task 5: Admin `/admin` and `/admin/cases/:id`: queue, closed requests, items, corrections, stock count, disposals, students, campus (map, insights, areas)
### Task 6: Principal `/principal` and `/principal/cases/:id`: cases, disposals, flags, missing items, log with check and export, item trace, staff, high-value list, campus

## Phase 4: switchover

### Task 7: Migration `20261224109000_switchover.sql`
- [ ] Failing tests on sample old data: stops on an accepted claim at the desk; moves items, photos and receipts; tells people; old tables private and read-only; old functions closed
### Task 8: Remove the old screens, API modules, types and tests; add `/earlier`
### Task 9: Browser tests: no match, later match, approval to handover, high value, rejection and appeal, wrong-code lock, areas, suspension, no WebGL
### Task 10: README, DEPLOY, CLAUDE.md, full check, review, merge into local `master`
