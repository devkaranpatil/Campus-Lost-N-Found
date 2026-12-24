# College-run custody system: design

Date: 2026-12-24
Status: approved by the owner on 2026-12-24

## Goal

Turn CampusFind from a student-to-student app into a system the college
administration runs. Found items are held at the guard desk. Students can only
ask whether something they lost is there. No single staff member can release,
hide or dispose of an item alone, and every step is logged.

Success means:

- A student can ask about a lost item and never sees what is at the desk until a request is approved.
- A request that matches nothing closes by itself without any staff work.
- No item can be handed over without an admin's approval and the student's pickup code. High-value and disputed items also need the principal.
- These rules hold when someone calls the API directly, not only in the app.
- The principal can trace any item from intake to handover, with names, times and reasons.

## Decisions made with the owner

| Question | Decision |
|---|---|
| Approval | Based on risk: an admin verifies every claim; the principal also approves high-value items, disputes, appeals and disposals |
| Appeals and escalations | The principal can approve an appeal, or an escalated case with no item chosen yet, without an admin approving first |
| Students who leave | The college keeps their requests after they delete their account |
| What students see | Private request only. No browsing |
| No match | The request closes automatically and is not sent to staff. It is rechecked against new items for 60 days |
| Match | A chat opens: scripted assistant questions first, then an admin in the same chat |
| Staff in the chat | Admins, and the principal on escalated cases. Never guards |
| AI | Existing free matching (gte-small) plus scripted questions. No paid model |
| High-value by default | Electronics and Wallets. Staff can mark other items high-value; only the principal edits the default list |
| Platform | New tables in the existing Supabase project |

Defaults chosen in this spec, open to change in review: 14 days to collect,
7 days to appeal, 3 live requests, 5 submissions per 7 days, 5 wrong codes
before a lock, 60 days before an item can be disposed of. All are rows in
`campus_private.settings`.

## Roles

`campus.profiles.role` becomes `STUDENT`, `GUARD`, `ADMIN` or `PRINCIPAL`.
Today's `ADMIN` means guard, so existing rows change `ADMIN` to `GUARD` and
`USER` to `STUDENT`.

| Action | Student | Guard | Admin | Principal |
|---|---|---|---|---|
| Submit, withdraw, appeal own request | yes | | | |
| Log an item, hand over an approved item | | yes | | |
| Ask for a correction to an item | | yes | | |
| Approve corrections, count stock, propose disposal | | | yes | |
| Read chats, choose the matching item, approve, reject, escalate | | | yes | escalated cases |
| Decide escalated cases, revoke an approval, approve disposal | | | | yes |
| Suspend students | | | yes | yes |
| Assign staff roles, suspend staff, edit the high-value list | | | | yes |
| Read the log | | own entries | own and guards' entries | everything |

- There is one sign-in page. The role decides which dashboard opens.
- Staff cannot submit requests. A member with a live request cannot be made staff.
- Nobody can change their own role. The last principal cannot be demoted, suspended or leave.
- More than one principal account is allowed, so cases do not stall during leave.
- The first principal is set once in SQL (see Switchover).
- The person who approves a request must differ from everyone who logged or releases that item, checked by user id. This still holds if someone's role changes. An admin who sent a case up cannot also decide it as principal.
- The same guard may log and release an item, because a small desk may have one guard on duty. The admin's approval sits between the two.

## Request states

```
submit -> no match -> NOT_AT_DESK -> (new item matches) -> QUESTIONS
       -> match ----> QUESTIONS -> ADMIN_REVIEW -> APPROVED -> COLLECTED
                                        |  ^            |
                                        v  | send back  v
                                 PRINCIPAL_REVIEW    EXPIRED
                                        |
                       REJECTED <-------+   (admins can reject too)
```

| State | Student sees |
|---|---|
| `NOT_AT_DESK` | "Not at the desk. We'll tell you if that changes." |
| `QUESTIONS` | "Verification started. Answer a few questions." |
| `ADMIN_REVIEW`, `PRINCIPAL_REVIEW` | "Being checked by the college" |
| `APPROVED` | Item photo, pickup code with QR, and the collect-by date |
| `COLLECTED` | When it was collected, and "Tell the college if this wasn't you" |
| `REJECTED` | The reason, and an appeal button if one is available |
| `WITHDRAWN`, `EXPIRED` | Closed |

- A `NOT_AT_DESK` request becomes `EXPIRED` after 60 days.
- An `APPROVED` request not collected in 14 days becomes `EXPIRED`, and the item is available again.
- A student can appeal a staff rejection once, within 7 days. It goes to the principal. Automatic closures have no appeal; the student can submit a clearer description.
- Every staff decision needs a written reason. The student sees the reason for a rejection. Internal notes are separate and staff-only.

### When the principal must decide

An admin's approval moves the case to `PRINCIPAL_REVIEW` instead of `APPROVED` if any of these is true:

- the item is high-value;
- another request in `ADMIN_REVIEW` or `PRINCIPAL_REVIEW` still has that item as a possible match;
- the admin chose to escalate.

The principal can approve, reject, send the case back to the admin with a
question, or revoke an approval before collection.

## Item states

| State | Meaning |
|---|---|
| `HELD` | At the desk |
| `RESERVED` | Approved for one request |
| `RETURNED` | Handed over |
| `DISPOSAL_PROPOSED` | Waiting for the principal |
| `DISPOSED` | Donated or disposed of |
| `MISSING` | Not found during a stock count |

Items are never deleted. Guards cannot edit an item after logging it: they ask
for a correction with a reason, and an admin approves it. The log keeps the old
and new values. High-value can be switched on by any staff member and switched
off only by the principal.

## Data model

New tables in schema `campus`, all with RLS. Clients get no insert, update or
delete grants on them; every write goes through a checked SQL function.

| Table | Holds | Who can read |
|---|---|---|
| `desk_items` | Tag number, title, category, place found, received time, high-value flag, state, who logged it | Staff |
| `desk_item_details` | Distinguishing details recorded at intake | Staff |
| `desk_item_photos` | Bucket and path | Staff; the student once approved |
| `finder_receipts` | Receipt code, finder's name and contact, optional finder account | Admin, principal; the finder's own |
| `requests` | The student's description, place, date, state, deadlines | The student; admin and principal |
| `request_matches` | Request, item, match strength, `SUGGESTED`, `CHOSEN` or `RULED_OUT` | Admin and principal |
| `request_messages` | Chat: sender kind `ASSISTANT`, `STUDENT`, `ADMIN` or `PRINCIPAL`, text | The student; admin and principal |
| `request_notes` | Internal notes | Admin and principal |
| `decisions` | Who decided what, at which level, with the reason | Admin and principal |
| `request_codes` | Pickup code, wrong attempts, lock | The student only |
| `item_corrections` | Proposed change, reason, outcome | The guard who asked; admin and principal |
| `disposals` | Outcome, recipient, proposal and approval | Admin and principal |
| `stock_counts`, `stock_count_lines` | Each count and the result per item | Admin and principal |
| `question_sets` | Questions per category, in order | Nobody directly; used by functions |
| `audit_events` | The permanent log | See Roles |

Students read their request through a view or function that leaves out match
details, so "possible match" data cannot leak through the API. For guards, a
release lookup returns only the student's name, roll number, item tag, title
and photo.

Buildings, floors, areas, notifications and push subscriptions stay.
Notification types are extended for the new events.

New photos go in a private bucket, `campus-desk-photos`, shown through
short-lived signed URLs.

## Matching

- The student submits through a new Edge Function, `submit-request`. It checks the caller and rate limit, computes the vector, then calls one service-only SQL function that saves the request, finds matches and sets the state in a single transaction. If the vector fails, nothing is saved and the student is asked to try again.
- A guard logs an item through SQL first, so intake never depends on the matching service. The `embed-item` function then adds the vector and rechecks `NOT_AT_DESK` requests. Items without a vector show as "Not matched yet", and each later `embed-item` or `submit-request` call retries up to 10 of them.
- Only `HELD` items received on or after the lost date can match.
- Match strength uses the current method: meaning similarity plus small boosts for the same place and close dates. A different category needs a higher score, because students and guards may categorise an item differently.
- The threshold starts at today's 0.83. It is tuned before switchover against a labelled set of at least 40 lost and found pairs, including near misses. A missed true match costs more than an extra admin review, so it is tuned towards catching true matches.
- From an unclaimed item, an admin can search automatically closed requests and link one by hand. This moves it to `QUESTIONS` and is logged.
- An automatic answer does reveal whether something similar exists. The submission limit, neutral wording and a red flag for repeated requests reduce this.

## Verification chat

- When a request enters `QUESTIONS`, the first question for its category is posted. Each student reply stores the answer and posts the next one. After the last (3 or 4 in total), the state becomes `ADMIN_REVIEW`.
- Questions are open ("What is on the lock screen?") and never repeat a fact from the item, such as "Is the case blue?".
- This logic runs in SQL, not an Edge Function, so a step cannot be skipped. The assistant never approves, rejects or comments on an answer.
- Messages are labelled Assistant, College admin or Principal. Admin messages show the staff member's name.
- Admins see the request, answers, possible items, recorded details and match strength side by side.
- Messages arrive live through Realtime. The chat closes when the request closes.
- The current chat helper stays, for signed-in students only. It turns plain words into a filled-in Ask form and no longer searches or shows items.

## Handover

1. The guard scans or types the pickup code and sees the student's name, roll number, item tag and photo.
2. The guard checks the college ID and confirms. For electronics, the guard also confirms that the student unlocked the device, or records why not.
3. One transaction marks the item `RETURNED` and the request `COLLECTED`, stores the collector's name and roll number on the handover record, and logs it.
4. The student gets an alert at once, so a handover they did not make is noticed.

Codes are random, and staff can never read them from the database through the
app. Students can open their code from any device they sign in on, which matters
when the lost item is their phone. The guard enters the item's tag together with
the code, so a wrong code counts against one item. Five wrong codes lock that
release until an admin issues a new code with a reason. There is no way to
release an item without a code.

## Finder receipts

Each logged item gives a random 8-character receipt code. If the finder has an
account, they get an alert and see it under My Receipts. Anyone can check a code
at `/receipt`; it shows only the category, the time logged and "Held",
"Returned" or "Closed".

## Stock counts and disposal

- An admin starts a count, which lists every `HELD`, `RESERVED` and `DISPOSAL_PROPOSED` item. Each is marked present or missing. A missing item becomes `MISSING` and alerts the principal. If found later, the principal restores it with a reason.
- After 60 days with no live request, an admin can propose donating or disposing of an item, with the recipient named. The principal approves or refuses.

## Audit log

- Every state change writes an `audit_events` row in the same transaction. If logging fails, the change fails.
- Each row has the actor's id, name and role at that time, the action, target, reason, old and new values, time, the previous row's hash and its own SHA-256 hash. Writes take a lock so the chain stays in order.
- Triggers block update, delete and truncate. Actor ids are plain values, so removing an account never removes history.
- Opening a case is logged, and its chat and matches can't be read, even through the API, until it is opened. Answers and contact details are not copied into the log.
- The principal can verify the chain, and export the log with its latest hash. Someone with direct database access could rebuild the whole chain, so an export kept outside the system is what proves it was not rewritten.
- The old `audit_log` stays read-only under "Before the change".

### Red flags for the principal

Wrong-code locks, missing items, corrections to high-value items, guards with
many corrections, students with many requests or rejections, and an
admin and guard pair involved in an unusual share of high-value releases. Each
links to its log entries. Flags prompt a look; they never block anyone.

## Screens

| Role | Routes |
|---|---|
| Signed out | `/` (explains the process), `/login`, `/register`, `/receipt` and the password pages |
| Student | `/ask`, `/requests`, `/requests/:id` (status, chat, code), `/receipts` |
| Guard | `/desk` (log item, hand over, items held, my corrections) |
| Admin | `/admin` (review queue, cases, items, corrections, stock counts, disposals, students) |
| Principal | `/principal` (escalations, disposals, red flags, log, staff, insights) |
| Everyone signed in | `/notifications`, `/account` |

- Removed: public Browse, item pages, the found-item report form, student claims, student-to-student messages and post flagging.
- The 3D campus model stays for admins and the principal, showing where items were found and lost. The Ask and Log forms keep the building, floor and area picker. Editing areas moves to admins.
- Pages keep using `frontend/src/api/`, with new modules `requests.ts`, `desk.ts`, `review.ts`, `oversight.ts`. The 593-line `GuardDashboard.tsx` is replaced by small per-role components.
- The existing visual style stays. Guard screens are designed for a phone first.

## Errors

- Functions lock the rows they change and check the state first. If two admins decide at once, the second is told the case has already been decided.
- Rule failures keep today's pattern: a clear message with `P0001`, or `42501` for permission.
- A suspended student's live requests are withdrawn and any reserved item becomes available. A student cannot leave CampusFind while a request is `APPROVED`.

## Existing data and switchover

Everything is built on a branch. The hosted project is not touched until the
owner approves deployment. The live frontend stops working once the new
migrations run, so both go out in one sitting.

1. Export the old campus tables.
2. Finish or reject accepted claims for items at the desk. The switchover migration stops with a message if any remain.
3. Run the migrations. Open items at the desk become `desk_items`, marked as moved from the old system, using the old high-value category defaults.
4. Old reports, claims and messages become read-only for the people involved, admins and the principal. Public reading is removed, old write functions lose their grants, and the old photo bucket becomes private.
5. People with open old reports get an alert: lost reports should be submitted again, and found items taken to the desk.
6. Set the first principal in the SQL editor, who then assigns admins and reviews the migrated guards.
7. Deploy the functions and frontend, then run the advisors and a smoke test.

There is no down migration. Going back means restoring the export and
redeploying the previous frontend.

## Testing

- **Database (`supabase/tests/`)**: every row of the role table, both allowed and refused, calling the API as each role; every state change and each invalid one; approver differs from logger and releaser; principal triggers; code lock; deadlines; log changes blocked and tampering detected; students cannot read match, item or note data; switchover on sample old data.
- **Matching**: the labelled set, run against the local stack.
- **Frontend**: unit tests for role routing and state display, plus lint and build.
- **Browser (`e2e/`)**: no match; later match reopens; normal approval to handover; high-value through the principal; rejection and appeal; wrong-code lock.
- Local seed accounts for all four roles. Docker is needed for database and browser tests.

## Build order

Each phase gets its own implementation plan and ends with passing tests.

1. **Database rules**: roles, tables, functions, audit log and tests.
2. **Student flow**: submitting, matching, chat, code and receipts.
3. **Staff dashboards**: guard, admin and principal.
4. **Switchover**: moving old data, removing old code, browser tests, README and DEPLOY.

## Known limits

- The app cannot detect an item that a guard never logs. The finder receipt and signs asking finders to insist on one are the defence.
- A guard holds the item, so they could describe it to a false claimant. Admins should ask for something the item does not show, such as a bill or IMEI. Unlocking the device at handover and the pairing red flag also help.
- An admin and the principal acting together could approve a false claim. The log would show it.

## Out of scope

A paid AI model, email or push delivery of alerts, several guard desks, SMS,
two-factor sign-in and automatic deletion of old chats.
