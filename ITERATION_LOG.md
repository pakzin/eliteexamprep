# Iteration log — Elite Exam Prep (5-iteration test & fix cycle)

Date: 2026-12-06. Baseline: Increment 1 + Increment 2 (study content, SuperAdmin-only
authoring, separated admin panel), running locally against PostgreSQL 16 on
http://localhost:3000 with demo seed data. Method for every iteration: automated
checks (Vitest, `tsc`, production build, 34-check smoke script) plus a browser-driven
audit of every surface (26 screenshots: landing, login, forgot-password, all student
pages, all portal pages, teacher and independent-teacher views, and 390px mobile),
including console errors and failed requests.

## Iteration 1 — Code & working

Scope: code health, server behaviour, access control.
Findings:
- 54/54 Vitest tests pass; `tsc --noEmit` clean; no TODO/FIXME markers. The only
  `console.log` calls are intentional dev/seed output (invite links in local dev,
  seed summaries).
- 34/34 smoke checks pass (login per role, grant-scoped questions, server marking,
  answer-key hiding, study import 403s, admin separation 307s, quiz dedupe and
  stale-revision 409).
- One dead-code smell in the resource library: an unused `qs()` helper and an
  unused `subjectIds` variable kept alive with `void` statements.
- `LoginForm` followed any `?next=` value, including a full off-site URL.
Fixes: removed the dead code; `LoginForm` now only follows local paths (`/…`,
never `//…`). No behaviour change to marking, grants, or access rules was needed.

## Iteration 2 — UI / UX audit (screenshots, all roles)

Scope: every page as student, orgAdmin, teacher, and independent teacher; desktop
1440px and mobile 390px; console errors and failed requests.
Findings:
- **Mobile layout broken (major).** Both app layouts used a fixed 240px sidebar in
  a row flex, so at 390px the content column was ~150px wide: headings wrapped
  word-by-word, study-card badges overlapped titles, and text was unreadable.
- **Favicon 404 (minor).** `/favicon.ico` returned 404 — the only failed request
  in the whole audit — so every page load logged a console error.
- **Landing page sparse (minor).** A headline, three buttons and one note; most of
  the viewport was empty, with no explanation of what is inside or how it works.
- **Progress page duplicate React keys (major, console errors).** Topic names
  repeat across subjects (Algebra under A-Level and IGCSE), and rows were keyed
  by topic name, producing "two children with the same key" errors and
  indistinguishable rows ("Algebra (0)" twice, with no subject shown).
- **Mastery wording contradictory (minor).** The dashboard showed a percentage
  next to an "Insufficient data" badge for topics with fewer than 3 attempts.
- **Portal grant line duplicated a name (minor).** "International Baccalaureate ·
  International Baccalaureate · IB Mathematics…" because the IB board carries
  the same name as the qualification.
- **Redundant portal section (minor).** "Live grants right now" restated the grant
  list directly above it.
- Paper, lecture, quiz, practice, library, bookmarks, profile, classes,
  students and content pages rendered cleanly with no console errors.

## Iteration 3 — Features audit (workflows & permissions)

Scope: invite and role rules end to end, in code and in the UI.
Findings:
- **Teachers were shown an invite form they cannot use (major UX/permission
  mismatch).** The portal nav showed "Teachers" to every institute staff member
  and the Teachers page showed the teacher-invite form, but the server rule
  (`canInviteTeacher`) allows only orgAdmins — a teacher submitting it always
  got a 403.
- **Pending-invites list was unscoped for teachers (minor).** The Students page
  showed teachers every pending invite in the organization, including teacher
  invites; the student list itself was already correctly scoped to their classes.
- Everything else matched the rules: students invite-only, grant-scoped library
  and study content, server-only grading and answer reveal, seat limits, and
  suspend/reactivate restricted to orgAdmins in the UI.
Fixes: the Teachers nav entry now appears only for orgAdmins; the Teachers page
shows teachers a read-only staff list with a note that only an orgAdmin can
invite teachers; the Students page now shows teachers only student invites.

## Iteration 4 — Design polish

Scope: the Iteration 2/3 fixes, applied as one coherent pass.
Fixes:
- **Responsive layouts.** Both layouts are now `flex-col` on small screens with
  the sidebar as a top bar and a horizontally scrollable nav, switching to the
  240px sidebar at `md:` and above. Study-list card headers wrap so badges no
  longer overlap titles.
- **Favicon.** A 32×32 indigo "E" icon is served from `public/favicon.ico`.
  (First attempt placed it under `src/app/`; Next's image pipeline rejected the
  RGB PNG inside the ICO and every page 500'd — caught by the recheck, reverted
  within the same cycle. See Iteration 5.)
- **Landing page.** Added a "What students get" card row (practice with
  marking, study library, topic mastery) and a three-step "How it works"
  section, in the existing visual language.
- **Dashboard mastery.** Topics with fewer than 3 attempts now read "answer N
  more to unlock mastery" instead of showing a percentage beside the
  "Insufficient data" badge.
- **Progress page.** Rows are keyed by topic id; each row and each topic-filter
  option now shows its subject ("Algebra · A-Level Mathematics"), so repeated
  topic names are distinguishable and the duplicate-key errors are gone.
- **Portal dashboard.** Grant labels collapse consecutive duplicate segments;
  the redundant "Live grants right now" section was removed (the expiring-grant
  warning was kept).

## Iteration 5 — Final verification

Checks after all fixes (dev server restarted on localhost:3000):
- Vitest 54/54 pass; `tsc --noEmit` clean; production `next build` passes.
- Smoke script 34/34 pass, including admin separation (307 for student/orgAdmin,
  200 for superAdmin).
- Focused recheck (7 screenshots + assertions): favicon 200 with content-type
  `image/x-icon` and no landing-page console errors; portal grant line no longer
  doubled and no live-grants section; progress page with zero console errors;
  teacher nav has no Teachers entry and the Teachers page shows the read-only
  note with no invite form; dashboard shows the unlock wording; mobile dashboard
  and study library render full-width with no horizontal overflow.
- The favicon regression above is the one issue this cycle introduced; it was
  caught by the recheck (500s + smoke failures), fixed by moving the icon to
  `public/`, and re-verified (smoke 34/34 again, favicon 200, landing 200).

## Extension iteration — practice loop, teacher tools, hardening (Phases 1–5)

Date: 2026-12-06. Brief: extend the existing app without rewriting it or
changing the stack, in phase order, finishing and testing each phase before
the next, hardening before a pilot of 10–15 real students. Worked against the
same local PostgreSQL 16 on http://localhost:3000 (never 127.0.0.1 — Payload
CSRF rejects cookie auth from other origins). One new Payload migration
(`20261206_182859`, created with `npm run migrate:create`; no existing
migration edited) adds practiceSessions, reviewItems, assignments, auditLogs,
rateLimits, aiRequests, question skills columns and the multi-part `parts`
JSON field. Schema changes were applied with `printf 'y\n' | npm run migrate`
(the dev-mode data-loss prompt hangs on non-TTY stdin).

### Phase 1 — Practice loop: BUILT and TESTED

- Practice sessions collection + `/app/practice/new`, session runner
  (`/app/practice/session/[id]`, progress bar, per-part inputs, aria-live
  feedback), summary (score, time, per-topic accuracy, mastery before→after,
  wrong questions linked to the mistake log, "Practise weakest topic" and
  "Back to dashboard"). Sessions persist in the database and resume from the
  dashboard. Selection in `src/lib/session-builder.ts` (grant-scoped pool,
  lowest-mastery / too-little-data weighting, 7-day correct-answer avoidance,
  ~40/40/20 difficulty balance, shortfall message).
- Timed mode: marks × 1.2 minutes, visible countdown, hints disabled,
  server-enforced expiry (startedAt + limit + 30s grace; remaining questions
  marked unanswered, session completed).
- "What to practise next" card on the dashboard; "Answer N more to unlock
  mastery. Start now." replaces the passive wording.
- Spaced review: `reviewItems` + `src/lib/review-schedule.ts` (1 → 3 → 7 →
  21 days, reset to 1 day on a wrong review); dashboard due-review card
  starts a review session.
- Mistake log at `/app/mistakes` (subject/topic filters, answer vs correct
  answer, worked solution, Try again; resolved after two correct answers).
- Tested: Vitest for session-builder, review-schedule, mistakes logic;
  exercised end to end in the Playwright journey (below) and by the seed's
  resumable session for Sara + 2 due reviews.

### Phase 2 — Security and reliability: BUILT and TESTED (with one gap, noted)

- Postgres-backed rate limiter (`src/lib/rate-limit.ts`, `rateLimits`
  table): forgot-password 3/hr, invite creation 100/hr/org, answer submit
  60/min/user, CSV upload 5/hr/org — wired into the routes, returning 429.
  Login limiting is Payload's own `maxLoginAttempts: 5` lock on the users
  collection; the limiter preset exists but is NOT wired in front of
  Payload's `/api/users/login` (login goes through Payload, not a custom
  route). The 429 paths were unit-tested, not load-tested.
- Seat enforcement at invite creation AND acceptance (409 when full),
  counting active students only; expired/not-yet-started grants block the
  student app with a friendly "contact your teacher" page. Verified live
  during e2e: repeated test runs filled all 10 Demo Institute seats and the
  invite route returned 409 until test students were suspended.
- Audit log (`auditLogs`, read-only, no delete) written from Payload
  afterChange/afterDelete hooks (grants, invites, role changes, suspensions,
  class deletes, content publish). Verified: 6 `grant.updated` rows appeared
  after a seed re-run. OrgAdmins see their org's entries at `/portal/audit`.
- `GET /api/health` (DB ping, version, time). `scripts/verify-services.ts`
  (`npm run verify:services`): Database PASS (local Postgres); Cloudinary
  SKIPPED and Brevo SKIPPED (not configured).
- Playwright (`@playwright/test`, `npm run test:e2e`, `playwright.config.ts`,
  `e2e/journeys.spec.ts`): 4/4 pass against the seeded dev server —
  (a) orgAdmin invite → dev accept link → password → 5-question session →
  summary; (b) teacher heatmap + CSV export download; (c) student cannot
  open /portal or /admin and cannot read another org via the REST API
  (filtered list returns only their own org); (d) superAdmin creates a
  grant via the Payload REST API and the owning org's portal shows it
  (grant creation through the admin UI form was NOT exercised).
  Note: only the Chromium headless shell could be downloaded in this
  workspace (the full Chromium download timed out); tests run headless.
  E2E debugging also caught a real marking bug — see Phase 3.
- Sentry: code only, switches on only when `SENTRY_DSN` is set; never
  exercised (no DSN). Neon backup/restore documented in DEPLOY.md.

### Phase 3 — Content depth: BUILT and TESTED (importer not run end to end)

- Question importer at `/admin/import` (superAdmin-only custom admin view):
  CSV/JSON upload, preview with Zod validation errors, upsert by slug,
  created/updated/skipped counts, downloadable CSV template
  (`GET /api/app/questions/template`). The preview/confirm API and mapper
  are unit-tested; the admin view itself was NOT clicked through in a
  browser in this run — marked NOT fully verified.
- Richer tagging: `commandWord`, required `difficulty`, `skills`, 
  `estimatedMinutes` on questions (migration + defaults for existing rows).
- Multi-part questions: `parts` JSON (per-part answer type, marks, hints,
  worked solution), marked per part via `markParts`; single-part questions
  unchanged.
- Seed data: `data/github/questions.json` expanded to 85 original questions
  (10+ per seeded topic, all three answer types and difficulties, one
  multi-part question). Verified in DB: 85 questions, commandWord populated
  on 77.
- BUG FOUND AND FIXED by the e2e run: `freeVariables` in `src/lib/marking.ts`
  treated function names (`cos`, `sin`) as variables, so the evaluation
  scope overwrote them with numbers and every trig/log algebraic answer
  returned 422 "Answer could not be evaluated." Fixed by skipping the `fn`
  of a FunctionNode; regression test added
  (`tests/marking.test.ts`, "does not treat function names as variables").
  This bug predates this iteration (any `cos(x)`/`sin(x)` answer in the
  student app would have failed) and is worth re-checking in the pilot.

### Phase 4 — Teacher portal: BUILT and TESTED (digest route not run live)

- Assignments collection + `POST/GET /api/app/assignments` (staff create;
  per-student status/score), `/portal/assignments` (create form + status
  table), student dashboard "Assigned to you" (due date, status, Start /
  Continue linked to the assignment's session). Status logic unit-tested
  (`tests/assignments.test.ts`).
- Class heatmap replaces the per-student list on `/portal/progress`:
  students × topics, mastery-band colour AND text, grey = no data, sticky
  first column, horizontal scroll, click a cell for that student's attempts
  on the topic; filters and CSV export kept. Exercised in the Playwright
  journey (heatmap renders, CSV downloads and contains a student name).
  Usability with 60 students was NOT load-tested (seed has 3–5 students).
- At-risk flags (`src/lib/at-risk.ts`) on the portal dashboard and heatmap;
  seed makes Liam the at-risk student (accuracy drop visible in the portal
  during e2e: "Accuracy fell from 100% to 20%").
- Weekly digest: `POST/GET /api/cron/weekly-digest` guarded by `CRON_SECRET`,
  Vercel Cron schedule in `vercel.json` (Mon 03:00 UTC = 08:00 Asia/Karachi),
  content via `src/lib/digest.ts` (unit-tested), sent via the existing
  email layer (logs when Brevo is unconfigured). The cron route was NOT
  invoked live in this run (no CRON_SECRET set, no Brevo) — NOT verified
  end to end.

### Phase 5 — Polish and AI hints: BUILT and TESTED (visual pass not repeated)

- `/admin/overview` is now the default admin landing page too
  (`views.dashboard` in `payload.config.ts`) with charts: weekly active
  students, attempts per day (last 30 days), seats-used bars per org (values
  printed beside every bar). Admin header avatar is an initials component
  (`AdminAvatar`, no external gravatar image).
- `next.config.mjs`: `experimental.reactCompiler` moved to top-level
  `reactCompiler: false`; build passes with no warning.
- Mobile: both `/app` and `/portal` navs now use a `MobileNav` client
  component — menu button (44px, aria-expanded) below 768px, full list on
  desktop. Global `:focus-visible` outline added. A full 375px screenshot
  pass was NOT repeated in this run; buttons in new components are 44px.
- Accessibility: answer feedback is aria-live, mastery badges carry text,
  heatmap cells carry text labels, inputs are labelled. The maths input
  (`MathInput`) has a symbol toolbar + live KaTeX preview.
- Dates: remaining `toLocaleDateString`/`toLocaleString` call sites
  (portal grants/students/content pages, dashboard recent attempts) moved
  to `formatDate`/`formatDateTime` ("5 Apr 2027" / "5 Apr 2027, 17:13").
- AI hints (OFF by default): `src/lib/ai-gateway.ts` (Zod-validated hint,
  leak check, 20/day/student, token/latency logging to `aiRequests`),
  `POST /api/app/ai-hint` (404 without a key), "Explain my mistake" on
  wrong answers and "AI hint" after authored hints run out in both the
  session runner and the single-question practice form; with no key the
  buttons are hidden and the "not part of this preview" note shows. The
  AI provider was NEVER called (no key) — gateway validation/leak-check
  unit tests use mocked responses only.

### Verification (this run, 2026-12-06)

- `npm run typecheck` — clean (3 pre-existing seed/page type errors found
  during this run and fixed: practiceSessions `as never` cast, assignment
  defs typing, nullable organizationId).
- `npm test` — 109/109 Vitest pass across 14 files (was 54 at the start of
  this iteration; +55 incl. session builder, review schedule, rate limit,
  at-risk, digest, AI gateway, assignments, marking function-name fix).
- `npm run test:e2e` — 4/4 Playwright tests pass (see Phase 2). Flakiness
  found and fixed along the way: dev-server hydration races (login/session
  submits landing pre-hydration), missing Origin header on cookie-auth API
  requests (Payload CSRF), and the marking bug above.
- `npm run build` — passes (Next.js 16.5, Turbopack); all routes build,
  including `/portal/assignments` and `/app/mistakes`.
- `npm run verify:services` — Database PASS; Cloudinary/Brevo SKIPPED.
- NOT run: `npm run smoke` (the older 34-check script) in this run; the
  Playwright suite supersedes it for the journeys it covers. The importer
  admin view, the cron route, and Sentry were not exercised live (above).

### External services — actually exercised vs code-only

- Exercised: local PostgreSQL 16 only (migrations, seed, all tests).
- Code-only, waiting for credentials: Neon, Cloudinary, Brevo, Sentry,
  AI provider. Do not claim any of them work.

### Demo logins (unchanged, password `Demo1234!` for all seeded accounts)

- Super admin (sandbox DB only): `admin@local.test` / `Admin1234!`
- OrgAdmin: `manager@demo-institute.example`; teacher:
  `teacher@demo-institute.example`; students: `sara@`, `liam@`, `maya@`
  @demo-institute.example; independent teacher: `rivera@example.com`;
  students: `noah@`, `ava@` @example.com. Seed also creates Sara's active
  session, 2 due reviews, 2 institute assignments, and Liam as at-risk.

### 5-minute supervisor click-through

1. Sign in as Sara (`sara@demo-institute.example`): dashboard shows "What
   to practise next" and a resumable session — resume it, answer, see the
   summary (score, per-topic accuracy, mastery before→after).
2. Mistake log (`/app/mistakes`): filter by topic, open a wrong answer's
   worked solution, Try again.
3. Sign in as the teacher (`teacher@demo-institute.example`):
   `/portal/progress` heatmap — click a cell for that student's attempts;
   Export CSV.
4. `/portal/assignments`: the two seeded assignments with per-student
   status; dashboard shows Liam's at-risk flag.
5. Sign in as super admin (`admin@local.test`): `/admin` lands on the
   overview with weekly-active, attempts-per-day and seats charts; then
   `/admin/import` for the question importer.

## Still open (not in this cycle's scope)

- Real `GITHUB_REPO_URL` for the seed (bundled sample data is used until it is
  set); Neon, Cloudinary and Brevo remain unexercised (no credentials) and are
  env-only additions.
- AI study assistant and OCR/LLM extraction remain the partners' backend scope
  and are shown disabled, as before.
- The smoke script creates a throwaway "Smoke Tester" student on each run; the
  demo data accumulates one per run. Re-seeding a fresh database clears it.
- CSV invite upload was not exercised with a real file in this cycle.
