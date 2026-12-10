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

## Six-phase upgrade (2026-12-07) — Phase 1 DONE, stopped at a clean boundary

Date: 2026-12-07. Brief: six phases in order (1 design system/app shell,
2 student loop, 3 teacher loop, 4 org/super admin, 5 hardening, 6 landing),
each finished, tested and honestly logged before the next; stack unchanged;
extend, never rewrite marking/mastery/learning-record/grants logic; a new
Payload migration for every schema change (none was needed in Phase 1).
Environment: this VM had no PostgreSQL and the sandbox `.env` points at Neon
(network-blocked from the sandbox, never circumvented). Local PostgreSQL 16
was reinstalled, cluster started, role/database `elite`/`elite_exam_prep`
created, all 4 migrations applied, seed re-run. All commands used the env
override `DATABASE_URI=postgresql://elite:elite@localhost:5432/elite_exam_prep`
(the sandbox `.env` was never edited and no secret value was printed).
Baseline before any code change: `tsc` clean, 109/109 Vitest (14 files),
production build passes. The sandbox `.env` has no `SUPERADMIN_EMAIL` /
`SUPERADMIN_PASSWORD` (they are documented in `.env.example`), so the seed
skipped the super-admin bootstrap; the account was created for verification
with `scripts/bootstrap-super-admin.ts` using the documented demo
credentials passed only as direct tool input, never printed or stored.

### Phase 1 — Design system + app shell: BUILT and TESTED

Built:
- Dependencies (only the allowed ones): lucide-react, sonner, recharts,
  react-hook-form + @hookform/resolvers, clsx, tailwind-merge,
  class-variance-authority, tw-animate-css, @radix-ui primitives
  (slot/dialog/alert-dialog/dropdown-menu/select/checkbox/radio-group/
  switch/tabs/tooltip/avatar/separator/progress/label/popover), cmdk.
- `src/app/globals.css` rewritten: Tailwind 4 CSS-first tokens, indigo 600
  primary, slate neutrals, emerald/amber/rose, `--radius: 0.5rem`, Inter via
  `next/font/google`, tabular numerals (`.tnum`), `:focus-visible` ring,
  KaTeX sizing. `reactCompiler: false` was already top-level in
  `next.config.mjs` (done in the earlier cycle) — verified, no change.
- `src/components/ui/` primitives: button (incl. loading spinner), input,
  textarea, label, card, badge (incl. success/warning), skeleton, progress,
  separator, avatar (+ `initialsOf`), table, dialog, alert-dialog, sheet,
  dropdown-menu, select, checkbox, radio-group, switch, tabs, tooltip,
  breadcrumb, popover, command (cmdk), combobox, sonner (`Toaster`).
- `src/components/app/`: `AppShell` (collapsible desktop sidebar persisted
  in localStorage, sticky top bar, Cmd/Ctrl+K palette via CommandDialog,
  notifications bell with count badge, theme toggle, user menu with initials
  avatar, bottom tab bar for students below 768px, menu Sheet for portal on
  mobile, 1200px content width), `PageHeader`, `StatCard`, `States`
  (EmptyState/ErrorState/InlineError/FormErrorSummary), `MasteryBadge`
  (colour AND text, always), `ScoreRing`, `TopicTile`, `DataTable`
  (search/sort/filter/pagination/CSV export).
- Theme: `ThemeProvider` + boot script (localStorage `eep-theme`, respects
  system preference), `ThemeToggle`, `suppressHydrationWarning`; `<Toaster />`
  in the frontend layout.
- Dates: `src/lib/format-date.ts` now defaults to Asia/Karachi with an
  optional per-user timezone parameter (was UTC); tests updated for the
  12:13 UTC = 17:13 Karachi case. Sweep: no `toLocaleDateString` /
  `toLocaleString` / `toLocaleTimeString` remains in `src/` or `scripts/`
  outside `format-date.ts`.
- Both layouts rewritten onto AppShell (`(frontend)/app` student nav +
  bottom nav + due-review/assignment notifications + grant-scoped topic
  palette; `(frontend)/portal` nav + pending-invite/expiring-grant
  notifications + student/topic/class palette). Grant-blocked card kept.
  `MobileNav.tsx` and `SignOutButton.tsx` deleted (no remaining references).
- States: `loading.tsx` (skeletons) + `error.tsx` under both `app/` and
  `portal/`; `(frontend)/not-found.tsx` (404) and `forbidden.tsx` (403).
- Forms migrated to react-hook-form + zodResolver with schemas in
  `src/lib/validation.ts` (extended: `loginSchema`, `setPasswordSchema`):
  LoginForm, StartSessionButton, BookmarkButton, PracticeNewForm (Select /
  Checkbox / RadioGroup; `practice/new` accepts `topics=` as well as legacy
  `topic=`), InviteForms (Select with `__none` = "No class assigned";
  CsvInviteForm restyled), ClassForm, ProfileForm, StudentActions
  (AlertDialog confirms + toasts), ForgotPasswordForm (same success message
  always — no enumeration), AcceptInviteForm, ResetPasswordClient,
  AssignmentForm, StudyCompleteButton, AiHintButton, SessionRunner
  (Progress/Badge/RadioGroup, Exit session button, keyboard: keys 1–4 select
  MCQ options, Enter submits/advances, typing untouched; MCQ labels show
  1–4), PracticeForm, StudyQuizRunner, MathInput, VerifyEmailClient.
- README.md updated (design-system section, tech-stack line). No new env
  vars in Phase 1, so `.env.example` / `DEPLOY.md` needed no change.

Bugs found by verification and fixed in Phase 1 (all in this run):
- **Radix Slot crash on every page (major).** `not-found.tsx` /
  `forbidden.tsx` used `<Button asChild><Link>`; Next renders those
  templates into every page's flight payload and Radix Slot throws there
  during SSR, poisoning the stream (server log: one Slot error per document
  request; the session page showed the browser "couldn't load" page).
  Fixed: plain `<Link>` + `buttonVariants()` classes in both templates,
  with a comment explaining why. Same pattern removed from SessionRunner
  (4 sites: expired/finished/Exit/summary links — the Exit link threw the
  same error during the session page's SSR), `States.tsx`, and both
  `error.tsx` files. After the fix the server log shows ZERO Slot errors
  for `/`, `/login`, `/app` and the session page. (TopicTile's and
  AppShell's asChild usages render clean and were left alone.)
- **Portal layout QueryError (major).** The new portal layout queried
  invites with `{ status: { equals: 'pending' } }`; invites have no `status`
  field, so every portal page 400'd. Fixed: fetch invites and filter
  unaccepted + unexpired in JS.
- **AcceptInviteForm / ResetPasswordClient regressions (major).** The
  Phase 1 rewrites added a required confirm-password field that the
  original flows never had; the e2e accept flow failed validation
  ("Confirm your password."). Both reverted to the original single-password
  fields. (`setPasswordSchema` stays exported in `validation.ts`, unused,
  for a future flow that needs confirmation.)
- **E2E selectors.** The journeys selected native checkbox/radio inputs;
  Phase 1 uses Radix role-based controls. `journeys.spec.ts` and
  `helpers.ts` now select by role (`checkbox`/`radio`/`radiogroup`), which
  is how users interact with the controls.
- **Missing super admin in the fresh database.** See environment note
  above; fixed for verification via the bootstrap script, not by editing
  `.env`.

How tested (all run live against local PostgreSQL 16):
- `npm run typecheck`: clean.
- `npm test`: 109/109 Vitest, 14 files (unchanged count — Phase 1 added no
  new pure-function modules; the format-date timezone change is covered by
  the updated `tests/format-date.test.ts`).
- `npm run build`: passes (production build, 25/25 static pages).
- `npm run test:e2e` (`e2e/journeys.spec.ts`, dev server on
  http://localhost:3000): 4/4 pass — invite→accept→5-question session→
  summary; teacher heatmap + CSV export; student blocked from /portal and
  /admin + cross-org API scoping; superAdmin grant creation visible in the
  portal. (Run against the dev server: journey (a) needs the dev-only
  accept link, which the production build suppresses.)
- Screenshot + interaction spec (temporary, deleted after the run):
  landing/login/Today/Cmd+K/dark-mode/practice-new/session/portal at
  1440px, Today + session at 375px — 2/2 passed, no horizontal overflow at
  375px, bottom tab bar visible, theme toggle adds `html.dark`.
  Keyboard-only check: Tab to the session answer input, type, Enter —
  feedback appears. Screenshots reviewed: shell, palette, heatmap and
  forms render correctly. Two review notes: (1) dark-mode cards on the
  OLD Today page stay white with light text — that page still uses
  hardcoded `bg-white` markup; it is rebuilt in Phase 2 (tokens
  themselves are correct; new-primitive pages go dark properly).
  (2) A black "N" badge overlapping the sidebar Collapse button in
  screenshots is the Next.js dev-tools badge (dev server only), not app UI.
  Reference screenshots were copied out of the repo to
  `~/workspace/elite-exam-prep-phase1-shots/` before the temp files were
  deleted; they are stale after Phase 2 and must be retaken for Phase 6.
- `npm run verify:services`: Database PASS (local Postgres); Cloudinary
  SKIPPED, Brevo SKIPPED (not configured).
- Server-log check: zero `Slot failed` errors and zero QueryErrors on the
  final build for `/`, `/login`, `/app`, `/portal/students`, and the
  session page.

NOT done / untested in Phase 1:
- Empty/error/loading states exist as components and route files, but not
  every surface uses `EmptyState` yet (Phase 2–4 pages adopt them as they
  are rebuilt); the `error.tsx` boundaries were not triggered live.
- Toasts are wired (sonner) but no journey asserts a toast; only the
  invite/accept/session flows were clicked through live.
- `/portal/settings` does not exist yet (profile link in the portal shell
  points at it) — Phase 4 work. The portal palette links to
  `/portal/classes/[id]` and `/portal/students/[id]`, which also do not
  exist yet — Phase 3/4 work. Clicking them 404s (the 404 page itself
  renders correctly).
- The 60-student heatmap usability, digest route invocation, Sentry, and
  the admin importer click-through remain as recorded in the previous
  cycle — untouched by Phase 1.
- External services: only local PostgreSQL was exercised. Neon,
  Cloudinary, Brevo, Sentry and the AI provider are code-only in this run
  (no credentials; Neon remains network-blocked from the sandbox).

### Where the next run continues (Phases 3–6 NOT started; Phase 2 DONE — see the Phase 2 section below)

Stop point: end of Phase 1, everything building and green (typecheck
clean, 109/109 Vitest, 4/4 e2e, production build passes). Next run starts
at Phase 2 with this environment already restored (PostgreSQL 16 running,
migrations applied, seed loaded, super admin bootstrapped; if the VM was
replaced, reinstall PostgreSQL 16, recreate role/database `elite`, run
`printf 'y\n' | npm run migrate` + `npm run seed` with the
`DATABASE_URI=postgresql://elite:elite@localhost:5432/elite_exam_prep`
override, and re-run `scripts/bootstrap-super-admin.ts` — the sandbox
`.env` still has no `SUPERADMIN_*` vars; never edit `.env`).
- Phase 2: rebuild `/app` as the Today screen on the new components
  (hero continue/recommendation card, 3 StatCards incl. streak — streak
  logic may be new in `src/lib`, reviews-due + assigned counts, TopicTile
  mastery grid, last 5 sessions); verify session setup/summary/mistakes/
  library restyling; confirm `topics` param + resume flows live. Backend
  (practiceSessions, session-builder, review-schedule, mistake log)
  already exists — do not rebuild it.
- Phase 3: `/portal` Needs-attention home; `/portal/classes/[id]` (Tabs:
  Heatmap/Students/Assignments, cell Sheet, "assign this topic");
  `/portal/students/[id]` (mastery, Recharts mastery-over-time, sessions,
  mistakes, assignments, teacher notes — notes may need a new field +
  migration); `/portal/progress` on DataTable; digest route invocation
  with a test CRON_SECRET locally.
- Phase 4: onboarding checklist; CSV invite wizard at
  `/portal/students/invite`; `/portal/invites`; `/portal/settings` seats
  panel; super-admin org-creation wizard + content status workflow
  (draft → in review → published + "Preview as student" — may need a
  schema change + migration); account flows incl. expired-session
  return-to-page.
- Phase 5: hardening (rate-limit login wiring decision — currently Payload
  `maxLoginAttempts` only; access-rule tests for any new collections;
  mobile 375px journey (a); keyboard-only + WCAG checks; performance
  sanity; `verify:services`).
- Phase 6: landing rebuild with REAL screenshots taken from the running
  app (retake — the Phase 1 shots are stale), FAQ, footer, favicon/OG,
  per-route titles.
- Seed + docs: verify ≥10 original questions per seeded topic across all
  answer types/difficulties (85 seeded in the previous cycle — recount);
  demo activity already seeded (Sara active session, due reviews, 2
  assignments incl. 1 overdue, Liam at-risk, audit entries). Update
  README/`.env.example`/`DEPLOY.md` for every change; final honest log
  sections per phase + the 5-minute supervisor demo script.
- Still pending on the user's side (NOT sandbox work): set the Vercel env
  vars + `APP_URL`, redeploy, run migrate + seed from their own machine
  against Neon (live site reaches Neon but tables do not exist yet — see
  the live-deployment note in memory). Do not claim the live site works.

## Six-phase upgrade (2026-12-07) — Phase 2 DONE, stopped at a clean boundary

Phase 2 scope: the student loop only. The `/app` surfaces were rebuilt on
the Phase 1 components (AppShell, PageHeader, StatCard, TopicTile, Card,
Badge, EmptyState, ScoreRing, buttonVariants). The backend was NOT
rebuilt: practiceSessions/reviewItems, the session-builder, review
schedule, marking, mastery and learning-record logic already existed from
the earlier extension iteration and were verified with tests instead. No
schema change was needed, so no new migration was created. No new
dependencies. README/`.env.example`/`DEPLOY.md` needed no changes (no new
env vars, no new routes to document).

### What was built

1. **Today screen** (`/app`): "Welcome back" PageHeader with an exam
   countdown; a continue-session / recommended-topic hero (or a
   first-step hero when neither exists); three StatCards — reviews due,
   teacher-assigned (nearest due date), and a day streak; an "Assigned to
   you" section (start assignment / open study item, status badges); the
   topic mastery grid on TopicTile with "Answer N more to unlock mastery"
   wording and a Start action; the last five sessions with Resume / See
   summary. All hardcoded `bg-white` cards from the old Today page are
   gone, so dark mode is correct.
2. **Streak logic** (new, `src/lib/streak.ts`): consecutive calendar days
   in Asia/Karachi by default, fed by attempts + quizAttempts +
   completions timestamps. A streak is alive through yesterday if today
   is empty; future dates are ignored. 9 Vitest tests.
3. **Practice setup** (`/app/practice/new`): topic multi-select pre-filled
   from the recommendation (`?topics=`) and from the `?recommendation`
   parameter; length 5/10/20 defaulting to 10; Practice/Timed/Review mode
   radios (Review mode was previously reachable only from per-subject
   buttons — it now has a radio, and in Review mode all subject topics
   are selected with the server filtering to due reviews). The
   shortfall message returned by the sessions create route (too few
   questions) is now surfaced as a toast instead of being ignored.
   Session-builder rules were verified, not rebuilt: live-grant subjects
   only, low/unknown-mastery weighting, skip recently-correct questions,
   ~40/40/20 difficulty mix (existing tests cover these).
4. **Question screen** (SessionRunner + standalone PracticeForm):
   progress bar + "Question N of M", timed countdown with 30s-grace
   wording, exit/resume, KaTeX stem, diagram ABOVE the answer area via
   `next/image` (`QuestionDiagram`, Cloudinary URLs allow-listed,
   local `/api/media/...` URLs served relatively — see the bug fix
   below), marks badge, difficulty chip, MCQ cards with keys 1–4 and
   Enter, numeric unit hint text, algebraic live KaTeX preview + symbol
   toolbar (pre-existing MathInput, now with an optional helper-text
   prop), hints revealed one at a time and LOGGED (`hintsUsed` on the
   stored session answer: `answerSessionSchema` + answer route; sessions
   only — the standalone practice form has no hints field, so nothing is
   logged there), inline feedback, worked solution, Next button.
   Keyboard-only sessions work: digits select MCQ options, Enter submits
   and advances (verified live).
5. **Timed mode**: limit = total marks × 1.2 minutes, hints disabled in
   the UI and stripped from the session payload the browser receives
   (verified by test), server rejects answers after start + limit + 30s
   grace (`isSessionExpired`) and auto-completes the session with
   unanswered questions scoring zero (verified by a new e2e journey that
   backdates `startedAt` via the superAdmin REST API and asserts
   `{expired: true}` plus completed status).
6. **Summary screen**: ScoreRing, time taken, accuracy by topic, mastery
   before → after with arrows and MasteryBadge, wrong-answer review
   cards, "Practise weakest topic" and "Back to Today" actions, and a
   reduced-motion-safe entrance (`motion-safe:` animation only).
7. **Mistakes + spaced review** (`/app/mistakes`): rebuilt on PageHeader /
   Card / Badge / EmptyState; subject/topic filters, show-resolved toggle,
   worked solution, "Try again" links, resolved-after-two-correct logic
   from the existing `computeMistakes` (verified, not rebuilt). The
   review schedule itself (1/3/7/21 days) was verified by existing tests.
8. **Library browse** (`/app/library`): text search (`q` param, Payload
   `contains` on question text), board/topic/year/difficulty filters,
   completed ticks (answered correctly at least once), bookmarks, and
   "Practise this topic" links — all on Cards with an EmptyState.
   `/app/study` and `/app/bookmarks` were restyled on the new components
   with existing logic kept (study keeps quiz best/latest scores;
   bookmarks gains the BookmarkButton so entries can be unbookmarked
   in place). The session page header uses PageHeader with breadcrumbs.
9. **Decisions logged**: (a) no `unit` field was added to questions — the
   numeric "unit hint" is static guidance text, because adding a field
   plus a migration for it was judged disproportionate; (b) hint-use
   logging covers sessions only (see item 4); (c) streak is a new pure
   module because no streak logic existed anywhere.

### Bugs found and fixed during Phase 2

1. **Radix Slot SSR crash in TopicTile** (real bug, pre-existing in
   Phase 1): rendering `/app` threw "Slot failed to slot onto its
   children" three times per server render (pages still rendered via
   client recovery, but the flight payload carried the error). Bisected
   by temporarily removing the tile grid (0 errors), then fixed by
   replacing `<Button asChild>` + `<Link>` with a plain `<Link>` +
   `buttonVariants()` — the same pattern Phase 1 used for templates.
   Verified: 0 Slot errors in the dev-server log across the full final
   e2e run, and the tile links still navigate to the pre-filled setup
   form (checked live).
2. **next/image rejected absolute localhost media URLs** (real bug,
   found by the temporary diagram fixture): Payload local storage
   returns `http://localhost:3000/api/media/file/...`, which next/image
   rejects as an unconfigured host, so any question with a diagram
   crashed the question page into its error boundary. Fixed in
   `normalizeQuestionImages`/`toRelativeMediaUrl` (`src/lib/sessions.ts`):
   absolute same-app `/api/media/...` URLs become relative paths;
   Cloudinary and other remote URLs pass through untouched. Regression
   tests added (2 new cases). The diagram fixture (temporary media row
   + question, created through the real REST upload path) verified the
   diagram renders above the answer area with its alt text; both fixture
   rows were deleted afterwards (question GET returns 404).
3. **Stray empty `<StatCard title="" … />`** left in the rewritten
   summary page during drafting — removed before verification, with its
   now-unused import.

### How it was tested (exact counts, all run)

- `npm run typecheck`: clean (tsc --noEmit, no errors).
- `npm test`: 125/125 Vitest tests across 16 files (109 pre-existing +
  9 new streak tests + 5 pre-existing sessions tests + 2 new
  sessions/URL-normalisation tests). All pre-existing tests pass.
- `npm run build`: production build passes.
- `npm run test:e2e`: 6/6 Playwright journeys pass on
  `http://localhost:3000` (headless Chromium shell) against the seeded
  local database, with a clean dev-server log (0 Slot errors, 0
  QueryErrors). Journeys 1–4 are the pre-existing ones; journey 5 is
  new (timed-mode hints-hidden + server expiry, see item 5 above);
  journey 6 is new (mistakes "Try again" as Sara, whose seeded attempts
  include wrong answers). Test students created by the runs were
  suspended afterwards (6 `e2e-student-*` accounts suspended; Demo
  Institute seats free).
- Temporary interaction checks (specs deleted after running, screenshots
  kept at `~/workspace/elite-exam-prep-phase2-shots/`): 375px Today and
  question screens — no horizontal overflow, bottom tab bar visible;
  keyboard-only session (keys 1–4, Enter submit/advance) — passes;
  dark mode — zero `bg-white` elements on Today, mistakes and library;
  mistakes "Show resolved" checkbox submits through the GET form
  (Radix Checkbox bubble input works); diagram fixture — renders above
  the answer area with correct alt text. 5/5 checks passed (two needed
  assertion fixes in the throwaway specs themselves: the Today heading
  is "Welcome back, Sara", not "Today"; the feedback locator had to be
  the feedback text, not `[aria-live]`).
- `npm run verify:services`: Database PASS (local PostgreSQL),
  Cloudinary SKIPPED, Brevo SKIPPED (both unconfigured).
- Services exercised: local PostgreSQL 16 only. Neon, Cloudinary,
  Brevo, Sentry and the AI provider are code-only in this run (no
  credentials; Neon remains network-blocked from the sandbox).

### Files changed (Phase 2 only)

- New: `src/lib/streak.ts`, `src/components/QuestionDiagram.tsx`,
  `tests/streak.test.ts`, `tests/sessions.test.ts`.
- Modified: `src/lib/sessions.ts` (image normalisation incl.
  `toRelativeMediaUrl`, `SessionAnswer.hintsUsed`),
  `src/lib/validation.ts` (`hintsUsed` in `answerSessionSchema`),
  `src/components/SessionRunner.tsx`, `src/components/PracticeForm.tsx`,
  `src/components/MathInput.tsx` (`helperText` prop),
  `src/components/PracticeNewForm.tsx` (Review mode, shortfall toast),
  `src/components/app/TopicTile.tsx` (`unlockText`, Slot fix),
  `src/app/(frontend)/app/page.tsx` (Today rewrite),
  `src/app/(frontend)/app/practice/new/page.tsx`,
  `src/app/(frontend)/app/practice/[id]/page.tsx`,
  `src/app/(frontend)/app/practice/session/[id]/page.tsx`,
  `src/app/(frontend)/app/practice/session/[id]/summary/page.tsx`,
  `src/app/(frontend)/app/mistakes/page.tsx`,
  `src/app/(frontend)/app/library/page.tsx`,
  `src/app/(frontend)/app/study/page.tsx`,
  `src/app/(frontend)/app/bookmarks/page.tsx`,
  `src/app/(frontend)/api/app/sessions/answer/route.ts` (store
  `hintsUsed`), `e2e/journeys.spec.ts` (2 new journeys).
- No migration. No README/`.env.example`/`DEPLOY.md` change.

### Demo logins (unchanged from Phase 1)

- Student: `sara@demo-institute.example` / `Demo1234!` (2 wrong of 4
  seeded attempts, 1 due review, active session, 2 assignments).
- Teacher: `teacher@demo-institute.example` / `Demo1234!`.
- Org admin: `manager@demo-institute.example` / `Demo1234!`.
- Super admin (local only): `admin@local.test` / `Admin1234!`.

### 5-minute click-through (supervisor demo)

1. Sign in as Sara → Today: hero offers "Resume session"; StatCards show
   1 review due, 2 assigned, 2-day streak; mastery grid says "Answer 2
   more to unlock mastery".
2. Click a topic tile's "Start practising" → setup form is pre-filled
   with that topic; pick Timed, 5 questions, Start practice.
3. Answer the first question (keys 1–4 for MCQ, Enter to submit) →
   inline feedback + worked solution → Next through to the summary:
   ScoreRing, mastery before → after.
4. Go to Mistake log → filter, open a worked solution, "Try again".
5. Switch to dark mode (moon icon, top right) → no white cards;
   shrink to 375px → no horizontal overflow, bottom tab bar visible.

### NOT done / untested in Phase 2

- The 60-student heatmap load check, digest route invocation, Sentry,
  and admin importer click-through remain untested, as recorded in the
  previous cycle — Phase 3/5 work, untouched here.
- EmptyState/error/toast coverage is still incomplete elsewhere in
  `/app` (e.g. the standalone practice page has no dedicated empty
  state for an ungranted question beyond the 404).
- The diagram check used a temporary fixture that was deleted; there
  are still 0 questions with images in the seed, so diagrams only
  appear once real media is uploaded (needs Cloudinary for production).
- `/portal/settings`, `/portal/classes/[id]`, `/portal/students/[id]`
  still do not exist (404s render correctly) — Phase 3/4 work.
- The bottom tab bar's position in the full-page 375px screenshot
  looks mid-page; that is a full-page-capture stitching artifact of a
  fixed-position element, not a layout bug (the in-viewport check
  passed and no overflow was measured).

### Where the next run continues (Phase 3)

Stop point: end of Phase 2, everything building and green (typecheck
clean, 125/125 Vitest, 6/6 e2e, production build passes, clean
dev-server log). Environment already restored (PostgreSQL 16 running,
migrations applied, seed loaded, super admin bootstrapped; if the VM
was replaced, reinstall PostgreSQL 16, recreate role/database `elite`,
run `printf 'y\n' | npm run migrate` + `npm run seed` with the
`DATABASE_URI=postgresql://elite:elite@localhost:5432/elite_exam_prep`
override, and re-run `scripts/bootstrap-super-admin.ts` — the sandbox
`.env` still has no `SUPERADMIN_*` vars; never edit `.env`). Phase 3
per the Phase 1 plan: `/portal` Needs-attention home;
`/portal/classes/[id]` (Tabs: Heatmap/Students/Assignments, cell Sheet,
"assign this topic"); `/portal/students/[id]` (mastery, Recharts
mastery-over-time, sessions, mistakes, assignments, teacher notes —
notes may need a new field + migration); `/portal/progress` on
DataTable; digest route invocation with a test CRON_SECRET locally.
Still pending on the user's side (NOT sandbox work): Vercel env vars +
`APP_URL`, redeploy, migrate + seed from their own machine against
Neon (live site reaches Neon but tables do not exist yet). Do not claim
the live site works.

## Six-phase upgrade (2026-12-07) — Phase 3 DONE, stopped at a clean boundary

Phase 3 scope: the teacher loop only, run in PARALLEL with quality
gates: three worker streams (A: portal home + progress; B: class page
+ student profile; C: assignments UX + digest + portal polish) under
one coordinator, with tight file ownership per stream. Shared files
(`src/lib/*`, validation, migrations, e2e, UI primitives, AppShell)
were coordinator-only; workers reported shared-change proposals
instead of editing them. The backend was NOT rebuilt: assignments,
at-risk flags, heatmap data (`loadPortalReport`), and the
weekly-digest route already existed from the earlier extension
iteration and were verified instead. One coordinator-only schema
change: a `teacherNotes` textarea on the users collection (field
access: superAdmin/orgAdmin/teacher only, never students), via
exactly one new migration `20261207_214245` created with
`npm run migrate:create` and applied locally; no existing migration
edited. No new dependencies. README/`.env.example`/`DEPLOY.md`
needed no changes (no new env vars; the digest route and cron
schedule already documented).

### What was built

1. **Needs-attention portal home** (`/portal`, Stream A): PageHeader
   "Needs attention"; weekly-activity StatCards (attempts + active
   students, last 7 days, scoped to the teacher's classes);
   at-risk students with flag REASONS verbatim from `flagAtRisk`
   (inactive 7+ days, accuracy drop 15+ pts, 2+ overdue), each
   linking to the student profile; overdue assignments per student
   with class + due date; each class's weakest topic (lowest average
   mastery, only topics with 3+ attempts per student; otherwise
   "Insufficient data"); exam-access/seats section rebuilt on
   Cards/Badges with the 30-day expiry warning kept.
2. **Class progress on DataTable** (`/portal/progress`, Stream A):
   per-student-per-topic rows with search, sort, pagination and CSV
   export; class/topic/date-range GET filters (date range re-derives
   mastery from attempts in range via the existing
   `calculateMastery`; no range = all-time report data). The heatmap
   moved to the class page; the header says so and links there.
3. **Class page** (`/portal/classes/[id]`, Stream B): Tabs
   Heatmap/Students/Assignments. Heatmap: students × topics, mastery
   colour + percentage, grey dash for insufficient data, sticky name
   column, horizontal scroll inside the table wrapper, one report
   load + capped attempts query (no N+1); cell click opens a Sheet
   with that student's attempts on the topic; column headers link
   to `/portal/assignments?new=1&classId=…&topicId=…`. Students tab:
   roster with flags + per-row Assign links. Assignments tab:
   read-only per-student status/score. Server-side scoping:
   cross-org or unassigned-teacher class IDs 404.
4. **Student profile** (`/portal/students/[id]`, Stream B): mastery by
   topic (weakest first, "answer N more" wording under 3 attempts),
   Recharts mastery-over-time chart (weekly accuracy + cumulative
   recency-weighted mastery from attempts; Monday-UTC week buckets),
   recent sessions, open mistakes via existing `computeMistakes`,
   assignment history via `assignmentStatusForStudent`, at-risk
   flags, and PRIVATE teacher notes (react-hook-form, saved via new
   `PATCH /api/app/students/:id/notes`, staff-only with org/class
   checks server-side, 4000-char Zod limit in shared
   `teacherNotesSchema`).
5. **Assignments UX** (`/portal/assignments`, Stream C): "New
   assignment" Dialog; two-click creation from the assignments page,
   heatmap headers, and class rows; `?new=1&classId=&topicId=`
   pre-fill contract honoured (invalid/foreign ids ignored, params
   stripped on close); per-student status + score tables with
   "N of M completed" per assignment; toasts on success/failure;
   full keyboard operability (focus trap, Escape, labelled fields).
6. **Portal polish** (Stream C): hardcoded white surfaces removed
   from students/teachers/content/audit/classes list pages (tokens
   only); loading skeletons + error states verified present;
   dead-link audit: `/portal/settings` still 404s (Phase 4 work,
   intentionally left) and palette `[id]` links now resolve.
7. **Weekly digest**: verified, NOT rewritten. Route
   `src/app/api/cron/weekly-digest/route.ts` fails closed without
   `CRON_SECRET`, requires exact Bearer match, GET/POST both
   guarded; without Brevo `sendEmail` logs and the route reports
   `digestsSent: 0`. Verified live with a throwaway test secret
   (see testing below). Known limitation, not fixed (verify-only
   scope): no per-org try/catch, so one failing org fails the run.

### Bugs found and fixed during Phase 3

1. **Progress filter overflow at 375px** (real bug, found by the
   coordinator's temp checks): the class/topic `<select>` elements
   sized to their longest option (~403px), overflowing the 375px
   viewport by 44px. Fixed by the coordinator: selects/date inputs
   got `w-full min-w-0` and each filter field wrapper got
   `min-w-0 flex-1 … sm:flex-none`, so fields share the row and
   shrink. Re-probed: page scroll width 375px; the wide table
   itself scrolls inside its `overflow-x-auto` wrapper, as designed.
2. **No product bugs in the streams' code.** Two e2e failures during
   verification were cold-dev-server compile timeouts, not app bugs:
   the first run's journey 1 timed out while routes compiled, and
   the heatmap/notes journeys needed response-based waits for
   first-hit route compiles (`/api/app/assignments`,
   `/api/app/students/[id]/notes`). Both were fixed in the tests
   (route warming + `waitForResponse` with 90s), and the routes
   themselves were proven working (assignment POST returned 201 via
   curl; the probe row was deleted afterwards). No app code changed
   for these.

### How it was tested (exact counts, all run)

- Baseline before streams: typecheck clean, 125/125 Vitest,
  production build passes (verified by the coordinator).
- Per-stream: each worker ran typecheck + `npm test` green before
  reporting (125/125, unchanged count — no new pure modules).
- Combined (coordinator, after integrating the shared
  `teacherNotesSchema` change + the overflow fix): `npm run
  typecheck` clean; `npm test` 125/125 Vitest across 16 files;
  `npm run build` passes.
- `npm run test:e2e`: **9/9 Playwright journeys pass** on
  `http://localhost:3000` (headless Chromium shell) against the
  seeded local database, with a warm dev server (cold-compile
  timeouts documented above). Journeys 1–6 are the pre-existing
  ones (journey 2 updated: progress table + CSV button instead of
  the old heatmap page); journey 7 is new (teacher assigns a topic
  from the heatmap → assignment created → student sees it on
  Today → assignment deleted afterwards); journey 8 is new
  (student profile renders, chart renders, teacher note saves and
  persists across reload, note cleared afterwards); journey 9 is
  new (digest route: 401 without/wrong token, 200 with the test
  `CRON_SECRET` from the Playwright webServer env, `digestsSent:
  0`, `digestsSkippedNoEmail: 2`). Test students from the runs
  were suspended afterwards (0 active `e2e-student-*` accounts;
  Demo Institute seats free); no E2E assignments remain; Sara's
  notes are empty.
- Temporary interaction checks (specs deleted after running,
  screenshots kept at `~/workspace/elite-exam-prep-phase3-shots/`):
  3/3 passed — portal home + progress at 375px (no page overflow
  once settled, dark mode with 0 `bg-white` elements), class
  heatmap at 375px (wrapper scrolls, cell Sheet opens with Enter
  and closes with Escape, profile dark-mode clean), assignment
  Dialog opens/closes by keyboard.
- `npm run verify:services`: Database PASS (local PostgreSQL),
  Cloudinary SKIPPED, Brevo SKIPPED (both unconfigured).
- Server log across the final e2e run: 0 Slot errors, 0
  QueryErrors. Seven "destination stream errored" lines follow
  successful 200 responses — aborted-stream noise when Playwright
  navigated away mid-stream, not page errors. Digest "Brevo not
  configured — skipping email" lines confirm the skipped-send
  behaviour (7 lines across runs).
- Services exercised: local PostgreSQL 16 only. Neon, Cloudinary,
  Brevo, Sentry and the AI provider are code-only in this run (no
  credentials; Neon remains network-blocked from the sandbox).

### Files changed (Phase 3 only)

- Coordinator: `src/collections/Users.ts` (`teacherNotes` field),
  `src/migrations/20261207_214245.ts` + `.json` (new),
  `src/lib/validation.ts` (`teacherNotesSchema`),
  `src/components/portal/student-profile-notes-form.tsx` + notes
  route (import the shared schema), `src/app/(frontend)/portal/
  progress/page.tsx` (filter shrink fix), `e2e/journeys.spec.ts`
  (journey 2 updated, journeys 7–9 new), `playwright.config.ts`
  (test-only `CRON_SECRET` for the dev server).
- Stream A: `src/app/(frontend)/portal/page.tsx`,
  `src/app/(frontend)/portal/progress/page.tsx`,
  `src/components/portal/attention-{at-risk,overdue,weakest-topics,
  weekly-summary}.tsx`, `src/components/portal/
  progress-mastery-table.tsx`.
- Stream B: `src/app/(frontend)/portal/classes/[id]/page.tsx`,
  `src/app/(frontend)/portal/students/[id]/page.tsx`,
  `src/components/portal/heatmap-grid.tsx`,
  `src/components/portal/student-profile-mastery-chart.tsx`,
  `src/components/portal/student-profile-notes-form.tsx`,
  `src/app/(frontend)/api/app/students/[id]/notes/route.ts`.
- Stream C: `src/app/(frontend)/portal/assignments/page.tsx`,
  `src/components/AssignmentForm.tsx`,
  `src/components/portal/assignment-{create-dialog,list,
  status-badge}.tsx`, token-only polish in portal
  students/teachers/content/audit/classes list pages.

### Demo logins (unchanged)

- Student: `sara@demo-institute.example` / `Demo1234!`.
- Teacher: `teacher@demo-institute.example` / `Demo1234!`.
- Org admin: `manager@demo-institute.example` / `Demo1234!`.
- Super admin (local only): `admin@local.test` / `Admin1234!`.

### 5-minute click-through (supervisor demo)

1. Sign in as the teacher → portal home "Needs attention": Liam
   flagged (reasons shown), overdue assignments listed, weakest
   topic per class.
2. Open the class → Heatmap tab: click a cell → Sheet shows that
   student's attempts on the topic → click "Assign this topic" in
   a column header → Dialog opens pre-filled → create → the
   assignment appears in the list.
3. Sign in as Sara → Today shows the new assignment under
   "Assigned to you".
4. Back as the teacher → open Sara's profile: mastery chart,
   sessions, mistakes, assignment history → save a private note →
   reload → the note persists (students never see it).
5. `/portal/progress`: filter by class/topic/date, Export CSV;
   shrink to 375px and switch to dark mode — no overflow, no
   white cards.

### NOT done / untested in Phase 3

- Heatmap usability with 60 students was NOT load-tested (seed has
  3 students per class; the grid uses one report load + plain
  buttons, but 60-row rendering was not measured).
- Digest per-org error isolation (one failing org fails the run)
  noted, not fixed — verify-only scope.
- Chart weeks are Monday-UTC buckets, not Asia/Karachi calendar
  weeks (deliberate approximation, recorded by Stream B).
- `PortalStudentReport.classes` carries names only, so
  weakest-topic matching joins on class name; duplicate class
  names in one org would merge (names are unique in practice).
- `/portal/settings` does not exist (Phase 4 work). The 60-student
  heatmap load check, Sentry, and admin importer click-through
  remain untested, as recorded previously.
- The temp 375px specs were deleted after running; only their
  screenshots remain.

### Where the next run continues (Phase 4)

Stop point: end of Phase 3, everything building and green
(typecheck clean, 125/125 Vitest, 9/9 e2e, production build
passes, no Slot/QueryError in the server log). Environment:
PostgreSQL 16 running, migrations applied (including
20261207_214245), seed loaded, super admin bootstrapped; if the VM
was replaced, reinstall PostgreSQL 16, recreate role/database
`elite`, run `printf 'y\n' | npm run migrate` + `npm run seed`
with the `DATABASE_URI=postgresql://elite:elite@localhost:5432/
elite_exam_prep` override, and re-run
`scripts/bootstrap-super-admin.ts` — the sandbox `.env` still has
no `SUPERADMIN_*` vars; never edit `.env`. Phase 4 per the plan:
org-admin onboarding checklist, CSV invite wizard + invites
management, seats panel + enforcement pages, super-admin
overview/wizards/importer/content workflow/audit, account flows
(welcome tour, forgot-password, session restore). The e2e suite
now needs a warm dev server (or generous timeouts) on a cold
start: first-hit route compiles can exceed 20s on this box —
run against a pre-started dev server with the local
`DATABASE_URI` override (and the test `CRON_SECRET` from
`playwright.config.ts` for the digest journey). Still pending on
the user's side (NOT sandbox work): migrate + seed from their own
machine against Neon (live site reaches Neon but tables do not
exist yet — re-check after the user runs them). Do not claim the
live site works.

## Six-phase upgrade (2026-12-07) — Phase 4 DONE, stopped at a clean boundary

Phase 4 scope: org-admin and super-admin only, run in PARALLEL with
quality gates: three worker streams (A: org-admin onboarding +
settings/seats + invites management; B: CSV invite wizard + org
wizard + audit log; C: admin overview/importer/content workflow +
account flows + Payload admin branding) under one coordinator, with
tight file ownership per stream. Shared files (`src/lib/*`,
validation, migrations, e2e, UI primitives, AppShell, payload
config) were coordinator-only; workers reported shared-change
proposals instead of editing them. The backend was NOT rebuilt: seat
enforcement, auditLogs + hooks, the question importer, content
collections, and `/admin/overview` already existed from the earlier
extension iteration and were verified instead; the streams built or
restyled the UI surfaces on Phase 1 components. One
coordinator-only schema change: Postgres enum values only — `orgAdmin`
added to the invites `role` enum and `in review` added to the
learning-contents `status` enum — via exactly one new migration
`20261207_224219` created with `npm run migrate:create` and applied
locally; no existing migration edited. No new dependencies.
README.md updated (wizard, invites/settings pages, in-review status,
orgAdmin-only audit); `.env.example`/`DEPLOY.md` needed no changes
(no new env vars). No seed changes: the existing seed already covers
every Phase 4 surface (orgs, classes, teachers, students, grants,
assignments, audit rows).

### What was built

1. **Org-admin settings + seats + onboarding** (`/portal/settings`,
   Stream A; was a 404): org details card, seats panel (per-grant
   used/total from `getLiveGrants`/`countSeatsUsed`, binding limit =
   smallest live grant, ≥90% usage warning, 14-days-before-expiry
   warning, `EmptyState` with no grants), read-only note for
   teachers, and the dismissible onboarding checklist (create class
   → add teacher for institutes only → invite students → assign
   first practice; steps derived from live counts; teacher step
   hidden for independent-teacher orgs; hides when all done).
   Dismissal is localStorage-only (`eep-onboarding-dismissed:<orgId>`),
   not server-persisted — see "Not done" below.
2. **Onboarding checklist on the portal home** (coordinator): the
   same checklist renders above the weekly summary on `/portal` for
   orgAdmins only (org-wide live counts), reusing the exported
   `OnboardingStep` shape; teachers see only needs-attention content.
3. **Invites management** (`/portal/invites`, Stream A): pending /
   accepted / expired states derived from `acceptedAt`/`expiresAt`,
   DataTable, Resend via the existing `POST /api/app/invites
   {resendInviteId}`. Revoke had NO endpoint (verified live: `DELETE
   /api/app/invites/:id` → 404; Payload REST delete superAdmin-only),
   so the coordinator added a `POST {revokeInviteId}` branch to the
   invites route (org-scoped, staff-only, refuses accepted invites,
   deletes via Local API with `overrideAccess` so the `afterDelete`
   hook writes `invite.revoked`) and wired Stream A's Revoke button
   to it (toast + refresh).
4. **CSV invite wizard** (`/portal/students/invite`, Stream B):
   3-step Upload → Preview → Results; client-side blob template
   (`name,email,class` + 2 example rows); per-row validation errors
   with physical line numbers; only valid rows sent; 429 surfaced
   distinctly with `Retry-After`; single invites remain from a Dialog
   composing the existing `InviteForm` unchanged. Pure parser
   `csv-invite-parse.ts` (quoted commas, BOM/CRLF, any header column
   order, duplicate detection, case-insensitive class matching).
5. **Create-organization wizard** (superAdmin, Stream B +
   coordinator): 4 steps (details → first orgAdmin email → exam
   access → review → create) as a Payload admin view at
   `/admin/create-organization`, plus `POST
   /api/app/admin/organizations` (superAdmin-only, Zod-validated,
   slug uniqueness, orgAdmin-email-not-an-account, full
   qualification→board→subject chain validation). The critical
   blocker Stream B found — `Invites.role` allowed only
   teacher/student, so no orgAdmin invite could exist — was fixed by
   the coordinator: `orgAdmin` added to the role select in
   `Invites.ts` and to `inviteSchema` in `validation.ts`; the staff
   single-invite route rejects `role: 'orgAdmin'` with 403 (only the
   superAdmin wizard endpoint may create orgAdmin invites); the
   wizard endpoint now creates the invite row (hashed token, 7-day
   expiry) + sends the email via `inviteEmail` + logs the dev link
   when email is unconfigured, and returns the dev accept link
   outside production when email is unconfigured (same pattern as
   the invites route). Acceptance needs no change: the accept route
   already sets the account role from the invite.
6. **Audit log** (`/portal/audit`, Stream B + coordinator): restyled
   on `PageHeader` + `AuditTable` (DataTable, search/action
   filter/sort/pagination/CSV; actor, role, organization, action,
   target, before/after diff capped at 10 lines, IP, time via
   `formatDateTime`). Access restricted to orgAdmin-only by the
   coordinator to match `canAccessAuditLog` and the `auditLogs`
   collection read access (both return `false` for teachers) and the
   brief — the `/portal/audit` guard blocks teachers, and the Audit
   log nav link shows only to orgAdmins. No dedicated `/admin` audit
   view was built: `auditLogs` is already browsable in the Payload
   admin panel (verified 200 as superAdmin). New audit actions +
   hooks (coordinator): `organization.created/updated/suspended/
   reactivated/deleted` (new hooks on Organizations), `user.reactivated`
   + `user.deleted` (Users afterChange/afterDelete), `invite.resent`
   + `invite.accepted` (Invites afterChange, update-only via
   `previousDoc`: token rotation = resend, `acceptedAt` set =
   acceptance). Class creation/update hooks intentionally skipped
   (only `class.deleted` exists) — logged as a remaining gap.
7. **Admin overview restyle** (Stream C): `OverviewView` rewritten
   on inline styles with Payload theme variables (the admin layout
   never imports `globals.css`): stat cards, Recharts 30-day attempts
   bar chart with text summary, seats-per-org table, grants expiring
   in 30 days with names resolved, recent signups (latest 10),
   loading + retry error states. Two real defects fixed: the old
   `fetchCollection` appended a second `limit=100` to an attempts
   query already carrying `limit=2000` (silent undercount), and the
   old "Seats" stat summed `seatLimit` across per-subject grants
   while enforcement uses the smallest grant limit — the table now
   shows active students vs. smallest active grant limit.
8. **Question importer restyle + end-to-end verification** (Stream
   C): `ImportQuestions` restyled (Payload theme vars, labelled
   controls, scrollable preview with Difficulty column,
   `role="status"`/`role="alert"`; upload/preview/confirm logic
   unchanged). Verified live in the UI with throwaway slugs, then
   deleted: template CSV, 3-row preview (1 valid, 2 errors), confirm
   "1 created, 0 updated, 2 skipped", re-run "0 created, 1 updated,
   2 skipped" (upsert by slug proven), JSON multi-part import.
   Question fields verified: `difficulty` required with DB default
   `'medium'`; `commandWord`/`estimatedMinutes` from migration
   `20261206_182859`; `skills` separate table; `parts` jsonb; live
   counts 85 questions (36 easy / 37 medium / 12 hard). Preview
   payload still lacks `commandWord`/`skills`/`estimatedMinutes`
   columns (route-owned) — logged below.
9. **Content workflow** (Stream C + coordinator): `status` gains
   `'in review'` (draft → in review → published; student gates all
   require `published`, so no gate change was needed; `StudyContentLike`
   type updated). Preview endpoint `GET /api/app/study/preview?id=`
   (superAdmin-only, always returns the student projection with
   answer keys hidden, read-only, nothing recorded) and
   `/admin/content-preview` view ("Preview as student", KaTeX via
   `MathText`/`MathBlock`, lists all non-published items).
10. **Payload admin branding** (Stream C + coordinator):
    `AdminAvatar` verified NOT broken (collection header shows `SA`
    initials, zero `<img>`) and left untouched. `AdminLogo`/
    `AdminIcon` built per Payload 3.94.2
    `admin.components.graphics.{Icon, Logo}` (inline SVG, indigo
    rounded square + Σ, wordmark in `currentColor`) and registered
    by the coordinator with both new views in `payload.config.ts`.
    No colour theming exists in this Payload version (only
    `admin.theme`). Pre-existing finding: custom admin views render
    without the Payload shell (no header/nav), unlike collection
    pages.
11. **Account flows** (Stream C + coordinator): 3-step welcome tour
    (`WelcomeTourGate`, role-aware copy, Skip/Back/Next/Escape,
    Radix focus trap; "seen" localStorage-only, keyed
    `eep-welcome-tour-seen:<userId>`) wired into the student layout
    by Stream C and into the portal layout by the coordinator.
    Forgot-password verified unchanged: unknown and existing emails
    return byte-identical `200 {"ok":true}`. Session restore: the
    coordinator added `src/proxy.ts` (Next 16 proxy convention,
    matcher `/app/:path*` + `/portal/:path*`) redirecting to
    `/login?next=<full pathname + search>` when the `payload-token`
    cookie is absent (cookie name verified live via Set-Cookie; no
    `cookiePrefix` override exists). Partial fix, logged honestly:
    an expired-but-present token still falls through to the layout
    redirect (`/login?next=/app` or `/portal`). Access-paused page
    verified live (no grants → "Your exam access has ended", history
    kept, no deletion).
12. **CSV parser fix** (coordinator): `parseCsvInvites` in
    `src/lib/validation.ts` rewritten with a quoted-field parser and
    physical line numbers (header-aware). The old version was off by
    one when a header was present and split naively on commas (a
    name like `Doe, Jane` broke). Existing test still passes
    (counts only); 3 new cases added (quoted comma, header line
    numbers, blank-line line numbers).

### How it was tested (exact counts, all run)

- Per-stream: typecheck + Vitest green before merge (Stream A:
  HTML/API probes only, no browser check — see below; Stream B:
  146/146 across 18 files, 7/7 CSV Playwright checks, 16/17 audit
  checks, 9/9 SSR checks; Stream C: typecheck clean, 146/146,
  temp Playwright suite 5/5).
- Combined: `npm run typecheck` clean; `npm test` 149/149 across 18
  files (125 baseline + 13 csv-invite + 8 audit-diff + 3 new
  CSV-parser cases); `npm run build` clean (production build, proxy
  listed as Middleware).
- `npm run test:e2e` 13/13 on `http://localhost:3000` with a warm dev
  server (9 existing journeys + 4 new: CSV preview with invalid row
  → confirm → revoke + `invite.revoked` audit row; org wizard UI
  creates org + endpoint accept flow → new orgAdmin signs in, staff
  tour, `/portal/settings` shows `0 / 5 seats`; audit entry after a
  grant change + teacher blocked from `/portal/audit`; proxy
  redirect preserves the requested page). The welcome-tour journey
  was folded into journey 1 (tour shows on first sign-in, Skip,
  reload shows nothing). One pre-existing journey needed a longer
  timeout (cold session-runner compile; test issue, not an app
  bug). E2E test students suspended afterwards; Demo Institute back
  to 3 active students; 0 pending e2e invites; 0 probe orgs.
- Temp 375px/dark-mode/keyboard spec 4/4 (no horizontal overflow on
  settings/invites/CSV-wizard/audit at 375px; dark scheme body
  background Lab L* 1.77; CSV preview reachable + activatable by
  Tab/Enter; tour skippable by Tab/Enter) — spec deleted after
  running, like Phase 3.
- `npm run verify:services` with the local override: Database PASS,
  Cloudinary SKIPPED, Brevo SKIPPED. (Without the override it fails
  on the sandbox-blocked Neon string in `.env` — expected; the
  sandbox cannot reach Neon.)
- Live curl/API probes (coordinator + streams): seat enforcement at
  creation (409 at 3/3) and acceptance (409, no user created);
  grant-blocked `/app` access-paused page; resend token rotation;
  org-wizard endpoint 201 + `grant.created` audit row; mismatched
  board rejected 400; audit hooks verified firing for
  grant.created/updated/deleted, invite.sent/resent/revoked,
  user.deactivated/roleChanged, class.deleted; orgAdmin REST returns
  only their org; content preview 200 with zero answer-key leakage,
  student preview 403, deleted draft 404.
- Server log: 0 Slot errors, 0 QueryErrors in the final dev-server
  log (the one DrizzleQueryError in the earlier log is fallout from
  the coordinator terminating stuck backends during the deadlock
  investigation below — "terminating connection due to administrator
  command" — not an app bug).

### Bugs found and fixed during Phase 4

1. **Organization delete deadlocked the database (coordinator,
   real, serious).** Deleting an organization via Payload REST hung
   for 54s, then 3.7min, twice, leaving `idle in transaction`
   sessions (`delete from "payload_preferences"`) and blocked
   `audit_logs` inserts, wedging the pool. Root cause: the new
   `organization.deleted` audit hook set `organizationId` to the org
   being deleted; `audit_logs.organization` is a foreign key to
   `organizations`, and the audit insert runs on a separate pool
   connection outside the delete transaction, so it waited on the
   delete transaction, which waited on the hook. Fix: the hook now
   writes `organizationId: null` (target id + before-snapshot kept;
   visible to superAdmins in `/admin`). Verified live afterwards:
   org create + REST delete completed in 111ms with the audit row
   written. Stuck backends were terminated by the coordinator and
   probe orgs cleaned up; no user data was affected.
2. **Session restore lost the destination page (Stream C found,
   coordinator fixed partially).** Unauthenticated `/app/mistakes`
   redirected to `/login?next=/app` because both layouts hardcode
   their root. Fixed with `src/proxy.ts` (see above); expired-token
   case remains a partial fix.
3. **Audit `DiffCell` crashed on rows with `before: null`** (Stream
   B, own code): regression test added, re-verified live.
4. **Overview undercount + wrong seats stat** (Stream C, see item 7
   above).

### What is NOT done / untested

- Onboarding dismissal and welcome-tour "seen" state are
  localStorage-only (both logged plainly in code); a server field
  would need a migration — Phase 5+ decision, not silently done.
- Digest per-org error isolation (one failing org fails the run)
  noted in Phase 3, not fixed.
- 60-student heatmap load unmeasured; chart weeks are Monday-UTC
  buckets, not Asia/Karachi calendar weeks (deliberate
  approximation); weakest-topic matching joins on class name.
- Class creation/update write no audit rows (only `class.deleted`
  exists) — intentionally skipped; audit rows written from custom
  routes/Local API have `actor`/`actorRole`/`ip` NULL (pre-existing;
  `getPayloadClient()` carries no user context) — logged, not
  fixed broadly.
- Content-preview view and logo/icon inside real admin chrome:
  rendering verified (views load, wizard UI journey passes), but
  dark-mode rendering and 375px checks for admin views were not run
  (admin views use Payload theme vars only); custom views render
  without the Payload shell (pre-existing).
- Importer preview payload lacks `commandWord`/`skills`/
  `estimatedMinutes` columns (created rows carry them).
- Forgot-password rate limit not exhausted/re-tested this phase;
  session-restore fix is partial (expired-but-present token).
- Sentry was not exercised (no DSN); the admin importer click-
  through and org-wizard UI journey ARE now covered (this phase).
- Stream A did no visual/browser check of its own pages (HTML/API
  probes only); the combined temp checks + e2e cover settings/
  invites at 375px and in dark mode, but Dialog/dismiss-click/
  keyboard behaviour of the checklist itself was not clicked
  through in a browser.
- CSV uploads count against the 5/hour/org limit: each full e2e run
  uses 1 Demo Institute upload; repeated runs within an hour can
  hit 429 (the wizard surfaces it correctly).

### Services exercised vs code-only

- Exercised: local PostgreSQL 16 only (migrate, seed, all journeys,
  probes). Everything else is code waiting for credentials: Neon
  (sandbox Postgres TCP blocked; migrate/seed against Neon still
  pending on the user's machine — the live site still shows missing
  tables until then), Cloudinary (local-disk fallback), Brevo
  (console-log fallback; no email sent), Sentry (unset), AI
  provider (unset; AI buttons hidden).

### Files changed (Phase 4)

- Stream A (new): `src/app/(frontend)/portal/settings/page.tsx`,
  `src/components/portal/seats-panel.tsx`,
  `src/components/portal/onboarding-checklist.tsx`,
  `src/app/(frontend)/portal/invites/page.tsx`,
  `src/components/portal/invite-mgmt-table.tsx`,
  `src/components/portal/invite-mgmt-create-dialog.tsx`.
- Stream B (new/edited): `src/app/(frontend)/portal/students/invite/page.tsx`,
  `src/components/portal/csv-invite-*.tsx`,
  `tests/csv-invite.test.ts`,
  `src/components/admin/org-wizard-form.tsx`,
  `src/components/admin/org-wizard-view.tsx`,
  `src/app/(frontend)/api/app/admin/organizations/route.ts`,
  `src/app/(frontend)/portal/audit/page.tsx`,
  `src/components/portal/audit-table.tsx`,
  `src/components/portal/audit-diff.ts`, `tests/audit-diff.test.ts`.
- Stream C (new/edited): `src/components/admin/OverviewView.tsx`,
  `src/components/admin/ImportQuestions.tsx`,
  `src/app/(frontend)/api/app/study/preview/route.ts`,
  `src/components/admin/content-preview.tsx`,
  `src/components/admin/AdminLogo.tsx`,
  `src/components/admin/AdminIcon.tsx`,
  `src/components/account-welcome-tour.tsx`,
  `src/app/(frontend)/app/layout.tsx`.
- Coordinator-only: `src/lib/audit.ts`, `src/collections/Organizations.ts`,
  `src/collections/Users.ts`, `src/collections/Invites.ts`,
  `src/collections/StudyContent.ts`, `src/lib/validation.ts`,
  `src/lib/access-rules.ts`,
  `src/app/(frontend)/api/app/invites/route.ts`,
  `src/app/(frontend)/api/app/admin/organizations/route.ts`,
  `src/components/portal/invite-mgmt-table.tsx` (revoke wiring),
  `src/components/admin/org-wizard-form.tsx` (copy),
  `payload.config.ts`, `src/app/(frontend)/portal/layout.tsx`,
  `src/app/(frontend)/portal/audit/page.tsx` (guard),
  `src/app/(frontend)/portal/page.tsx` (checklist),
  `src/proxy.ts` (new), `src/migrations/20261207_224219.ts` (+ JSON),
  `e2e/helpers.ts`, `e2e/journeys.spec.ts`,
  `tests/import-mapper.test.ts`, `README.md`.

### Demo logins (unchanged)

- Sandbox super admin `admin@local.test` / `Admin1234!` (local only).
- `manager@demo-institute.example`, `teacher@demo-institute.example`,
  `sara@demo-institute.example`, `rivera@example.com` — password
  `Demo1234!` for all seeded accounts.

### 5-minute click-through (supervisor demo)

1. Student: sign in as Sara → welcome tour → Skip → Today → start a
   5-question practice session → summary → Mistakes → Try again.
2. Teacher: sign in as the teacher → Needs attention → class page →
   Heatmap tab → Assign this topic → assignment created → sign in as
   Sara → assignment on Today.
3. Org admin: sign in as the manager → Needs attention (onboarding
   checklist) → Settings (seats panel) → Invites (resend/revoke) →
   Invite students → paste 1 good + 1 bad CSV row → Preview → Send.
4. Super admin: sign in at `/admin` → Overview (charts, seats,
   expiring grants, signups) → Create organization wizard →
   content-preview → Import questions (template → preview → confirm).

### Where the next run continues (Phase 5)

Stop point: end of Phase 4, everything building and green
(typecheck clean, 149/149 Vitest across 18 files, 13/13 e2e,
production build passes, verify:services Database PASS). Environment:
PostgreSQL 16 running, migrations applied (including
20261207_224219), seed loaded, super admin bootstrapped; if the VM
was replaced, reinstall PostgreSQL 16, recreate role/database
`elite`, run `printf 'y\n' | npm run migrate` + `npm run seed` with
the `DATABASE_URI=postgresql://elite:elite@localhost:5432/
elite_exam_prep` override, and re-run
`scripts/bootstrap-super-admin.ts` — the sandbox `.env` still has
no `SUPERADMIN_*` vars; never edit `.env`. A warm dev server on
`http://localhost:3000` with the local override (and the test
`CRON_SECRET` from `playwright.config.ts`) is required for e2e;
cold route compiles exceed 20s on this box. Phase 5 per the brief:
Postgres rate limiting + tests, access-rule tests for new
collections, Playwright journeys incl. mobile 375px, optional
Sentry, `/api/health`, `verify-services`, WCAG 2.2 AA, Lighthouse
90+ targets. Still pending on the user's side (NOT sandbox work):
migrate + seed from their own machine against Neon; Cloudinary +
Brevo credentials before the real pilot. Do not claim the live site
works. Do NOT start Phase 5 without a fresh coordinator brief.

## Six-phase upgrade (2026-12-07) — Phase 5 DONE, stopped at a clean boundary

Phase 5 scope: hardening and quality ONLY, run in PARALLEL with
quality gates: three worker streams (A: rate limiting + access-rule
tests; B: end-to-end expansion + health + performance; C:
accessibility sweep + hardening carryovers) under one coordinator,
with tight file ownership per stream. Shared files (`src/lib/*`,
validation, migrations, e2e, UI primitives, AppShell, payload
config) were coordinator-only; workers reported shared-change
proposals instead of editing them. No new product features were
built and no schema change was needed: no new migration, no
existing migration edited, no new dependencies. The backend was
NOT rebuilt: rate limiting, access rules, the digest route, the
health route and `verify-services` already existed and were
verified instead; the coordinator fixed only defects the streams
proved with tests or live probes. README.md updated (login lock
15 minutes, grant-scope filter guard, parts field rule, class
audit actions, digest failure reporting, contrast token change);
`.env.example`/`DEPLOY.md` needed no changes (no new env vars).

### What was verified and fixed

1. **Rate limiting** (Stream A + coordinator): all five presets
   proven — login 5/15 min via Payload's `maxLoginAttempts` lock
   (live-probed: 5 wrong passwords → lock, correct login after
   SQL unlock works, account restored), forgot-password 3/hour
   per email INCLUDING the exhausted path (never verified before:
   3×200, 4th/5th → 429 with `Retry-After`), invite creation
   100/hour per org (101st counted request → 429), CSV upload
   5/hour per org (6th → 429), answer submit 60/min per user
   (61st → 429). 31 new unit tests pin preset values, window
   math, per-key isolation and 429 shaping. The HTTP probes were
   deliberately NOT committed as Vitest tests (they consume real
   windows and need a dev server); the test file header says so.
   **Fix (coordinator): the login lock was 10 minutes while README
   and `RATE_LIMITS.login` said 15** — `lockTime` is now 15
   minutes and the tests pin the alignment.
2. **Access rules for all 25 collections** (Stream A + coordinator):
   41 new tests covering every collection including practiceSessions,
   reviewItems, assignments, aiRequests, auditLogs, rateLimits and
   the `teacherNotes` field, plus boundary cases (inclusive grant
   dates, `in review` content, multi-grant students) and direct
   tests of every collection's `access` functions. **Two HIGH
   defects found and fixed by the coordinator:**
   - **Multi-part `parts` answers leaked via Payload REST.**
     `GET /api/questions` as a student returned `parts[0].
     correctAnswer`/`workedSolution` while top-level keys were
     hidden (live-proven on `quadratic-parts-a-b`). Cause: no
     field-level rule on the `parts` JSON field. Fix: the same
     `role !== 'student'` read rule as `correctAnswer`. Safe:
     all server code reads questions with `overrideAccess` and
     `publicSessionQuestion` strips part keys itself; the
     library route omits `parts`. Re-proven live after the fix:
     `parts` is absent from the student REST response.
   - **Library topic filter overwrote grant scope.** Both
     `GET /api/app/questions` and `/app/library` replaced the
     grant-scoped `where.topic = { in: topicIds }` with
     `where.topic = { equals: <any topic id> }`, so a student
     with any live grant could fetch any topic's questions.
     Fix: a student topic filter outside `topicIds` now yields
     no rows in the route (staff filtering unchanged) and is
     ignored on the library page. Live-proven after the fix
     with a throwaway ungranted subject/topic (created, probed,
     deleted): filtered request → 0 docs, unfiltered → 85 docs.
   - **OrgAdmins could update organization `type`/`status`** despite
     the comment saying they could not. Fix: superAdmin-only
     field `update` access on both fields. Live-proven: an
     orgAdmin PATCH changing both is stripped, org stays
     `active`/`institute`.
   - Dead helpers left as-is, logged below (F5).
3. **End-to-end expansion** (Stream B): 3 new spec files, 5 new
   journeys, all passing — mobile 375px full student loop and
   teacher heatmap (no page overflow; table scrolls inside its
   wrapper; Sheet opens/closes with Escape), question importer
   click-through (template download → 1 valid + 1 invalid row →
   preview error → confirm counts → re-run upsert → throwaway
   question deleted), Sentry inert with no DSN (zero Sentry
   requests across a full session + forced errors), `/api/health`
   ok + `databaseMs`. **Performance measured honestly: Lighthouse
   was NOT run** (no Lighthouse binary in the sandbox; only the
   Chromium headless shell). Measured instead: warm anonymous
   GETs (`/` ~0.03–0.05s after first compile, `/login` ~0.04s,
   `/api/health` ~0.01s), authenticated SSR (`/app` 0.86–1.8s,
   `/app/mistakes` 0.8–1.7s, `/app/study` ~0.6s), build output
   (`.next/static` 6.0 MB; no per-route sizes — every route is
   dynamic), image audit (1 raw `<img>`: the org logo in
   AppShell; 1 `next/image`: QuestionDiagram). No scores are
   claimed. `verify:services` run: Database PASS, Cloudinary
   SKIPPED, Brevo SKIPPED.
4. **Accessibility sweep** (Stream C): 14 fixes in owned
   components — focus moves to feedback/question-top/end-state in
   SessionRunner (was lost to `<body>` on unmount), keyboard
   handler no longer hijacks typing keys (all inputs/textareas/
   selects/content-editable + modified keys skipped), timer gets
   `role="timer"`, hints and quiz results in `aria-live` regions,
   focus handling on PracticeForm Try-again, heatmap Developing
   cell amber-700 → amber-800 (4.48:1 → 6.32:1), heatmap table
   semantics (`caption`, `scope`), chart data alternative
   (sr-only point list) + dashed mastery line, KaTeX field label
   association, `role="status"` on silent success messages,
   `aria-sort` moved to header cells, maths toolbar `role="group"`,
   ineffective `aria-label` removed. Keyboard-only session proven
   live (Tab/Enter/1–4, focus to feedback, 21 stops no trap,
   Escape closes Dialog/Sheet). Field sweep over 7 student pages:
   zero unlabelled fields. Contrast check (throwaway script,
   deleted): light-mode **success-foreground on success 3.51:1
   FAIL** and muted-on-muted 4.35:1 marginal — **fix
   (coordinator): light tokens darkened** (`--success` 0.596 →
   0.52 oklch, `--muted-foreground` 0.554 → 0.52; `--chart-2`
   kept in sync); dark mode all pairs pass; heatmap/chart pairs
   pass after the amber fix.
5. **Carryovers** (Stream C proposals, coordinator-applied where
   low-risk and proven):
   - **Weekly-digest per-org isolation: APPLIED.** The cron route
     loop is now wrapped in try/catch; a failing org is recorded
     (`digestsFailed` in the response) and the run continues.
     Happy path re-proven live (200, `digestsFailed: 0`, 401
     without token). A deliberately-failing org was NOT staged,
     so the catch path itself is code-reviewed, not live-proven.
   - **Class create/update audit hooks: APPLIED.** `class.created`
     / `class.updated` added to `AUDIT_ACTIONS` + an `afterChange`
     hook on Classes (name-only snapshots, mirroring the delete
     hook; deadlock-safe — the referenced org still exists).
     Live-proven: manager creates + renames a class via REST,
     both audit rows appear.
   - **Chart week buckets Asia/Karachi: APPLIED.** New
     `mondayOfWeek` helper in `format-date.ts` (Karachi default)
     + 3 unit tests including the boundary case (Sun 20:00 UTC
     = Mon 01:00 PKT → 5 Apr bucket, not 29 Mar); the student
     profile page uses it; the caption now says "Solid line /
     Dashed line" instead of naming colours.
   - **Proxy expired-token case: NOT DONE** (see below).
   - **Org logo raw `<img>` in AppShell: left as-is** (renders
     fine, fixed 40×40, no shift observed; switching to
     `next/image` needs remote-pattern verification for
     Cloudinary/local URLs — follow-up, not a defect).

### Bugs found and fixed during Phase 5 (coordinator)

1. **Parts answer leak via REST** (HIGH, live-proven, fixed —
   see item 2 above).
2. **Grant-scope overwrite by topic filter** (HIGH, code-verified
   in two places, live-proven after fix — see item 2 above).
3. **Login lock 10 min vs documented 15 min** (fixed — see item
   1 above).
4. **OrgAdmin type/status update** (fixed — see item 2 above).
5. **Digest per-org failure abort** (fixed — see item 5 above).
6. **Contrast failures** (fixed — see item 4 above).
7. **Class audit gap** (fixed — see item 5 above).
8. **Chart UTC buckets** (fixed — see item 5 above).
9. One test needed updating mid-integration (the organizations
   test pinned the old no-rule state for `type`/`status`); the
   coordinator updated it to pin the new rule. No stream code
   needed product changes for test failures.

### How it was tested (exact counts, all run)

- Baseline before streams: typecheck clean, 149/149 Vitest,
  production build passes, `/api/health` ok, warm dev server.
- Per-stream: typecheck + Vitest green (Stream A 221/221 across
  20 files at its final run; Stream B typecheck clean + 5/5 new
  journeys; Stream C typecheck clean + 221/221 combined).
- Combined (coordinator, after all fixes): `npm run typecheck`
  clean; `npm test` **224/224 across 20 files** (149 baseline +
  72 Stream A + 3 new `mondayOfWeek` cases); `npm run build`
  clean (production build, proxy listed as Middleware).
- `npm run test:e2e`: **18/18** on `http://localhost:3000`
  with a warm dev server (13 existing + 5 new Phase 5 journeys).
  E2E test students suspended afterwards (15 `e2e-student-*`
  accounts suspended); 0 pending invites; Demo Institute back
  to 3 active students.
- Coordinator live probes (script under `/tmp`, deleted
  afterwards): **17/17 passed** — F1 parts hidden, F2 ungranted
  topic empty + granted library intact, F4 org type/status
  blocked, class.created/updated audit rows, digest 200/401 +
  `digestsFailed`. Probe subject/topic/classes created and
  deleted afterwards (0 remaining); Demo Institute still
  `active`.
- `npm run verify:services` with the local override: Database
  PASS, Cloudinary SKIPPED, Brevo SKIPPED.
- Server log across the final e2e run: 0 Slot errors, 0
  QueryErrors.
- Rate-limit probe rows from Stream A's HTTP probes (which had
  filled the Demo Institute invite/CSV windows) were deleted
  from `rate_limits` before the e2e run so journeys would not
  429; the table holds ephemeral windows only, no user data.

### What is NOT done / untested

- Digest catch path (one org throwing) is code-reviewed only;
  no failing org was staged. The `/app/library` page's grant-scope
  guard is likewise code-reviewed only — the live F2 probe covered
  the API route. Forgot-password rate limit was
  proven by Stream A probes, not re-proven by the coordinator.
  Auto-unlock after the 15-minute login lock was not waited out
  (config value pinned by test; 10-minute lock recovery was
  proven live in the prior run).
- `canAccessOrgRow` / `canAccessOwnRow` / `canStudentReadAssignment`
  remain unused helpers (Stream A F5). `canStudentReadAssignment`
  returns `true` for any orgAdmin/teacher with no org/class
  check and must NOT be wired in as-is; wire with scope checks
  or delete deliberately in a later pass.
- Proxy expired-token case left as-is (Stream C verified:
  validating the JWT in the proxy would need `jose`, a
  transitive-only dependency, or hand-rolled HMAC verification —
  wrong risk/benefit for a `?next=` precision loss; layouts
  already redirect safely). Logged, not fixed.
- Maths symbol toolbar is 17 Tab stops (not a trap; toolbar
  pattern with arrow keys is follow-up work). `/portal/classes`
  list has no per-class links (reachable via home card / Cmd+K).
  Chart caption change applied; the chart itself was not
  re-probed live after the bucket change (unit tests cover the
  helper; seeded attempts render the chart in e2e journey 7).
- Lighthouse was not run (no binary in sandbox); no
  Performance/Accessibility scores claimed. 60-student heatmap
  load still unmeasured. No real screen reader was available
  (aria verified via DOM/live-region checks only). Admin views'
  dark-mode/375px rendering still untested (Payload theme vars).
  Sentry still not exercised (no DSN; inertness proven).
  Onboarding dismissal + tour "seen" still localStorage-only.
  Weakest-topic class-name join, Monday-UTC wording elsewhere
  (none found beyond the chart), and audit actor/IP NULL for
  Local API writes remain as logged in Phase 4.
- The `parts` field rule hides `parts` from students at the
  Payload layer; any future server read of questions WITHOUT
  `overrideAccess` in student context would lose part text —
  all current reads use `overrideAccess` (verified by grep).

### Services exercised vs code-only

- Exercised: local PostgreSQL 16 only (migrate, seed, all
  journeys, probes). Everything else is code waiting for
  credentials: Neon (sandbox Postgres TCP blocked; migrate/seed
  against Neon still pending on the user's machine), Cloudinary
  (local-disk fallback), Brevo (console-log fallback; no email
  sent), Sentry (unset; inertness proven), AI provider (unset;
  AI buttons hidden).

### Files changed (Phase 5)

- Stream A (new): `tests/rate-limit-presets.test.ts`,
  `tests/access-rules-coverage.test.ts`.
- Stream B (new): `e2e/phase5-mobile.spec.ts`,
  `e2e/phase5-importer.spec.ts`,
  `e2e/phase5-sentry-health.spec.ts`.
- Stream C (edited): `src/components/SessionRunner.tsx`,
  `src/components/PracticeForm.tsx`,
  `src/components/StudyQuizRunner.tsx`,
  `src/components/portal/heatmap-grid.tsx`,
  `src/components/portal/student-profile-mastery-chart.tsx`,
  `src/components/admin/KatexField.tsx`,
  `src/components/admin/ImportLearningContent.tsx`,
  `src/components/InviteForms.tsx`,
  `src/components/VerifyEmailClient.tsx`,
  `src/components/app/DataTable.tsx`,
  `src/components/MathInput.tsx`,
  `src/components/portal/onboarding-checklist.tsx`.
- Coordinator-only: `src/collections/Questions.ts` (`parts`
  read rule), `src/collections/Users.ts` (`lockTime` 15 min),
  `src/collections/Organizations.ts` (`type`/`status` update
  rules), `src/collections/Classes.ts` (audit `afterChange`),
  `src/lib/audit.ts` (`class.created`/`class.updated`),
  `src/lib/format-date.ts` (`mondayOfWeek`),
  `src/app/(frontend)/api/app/questions/route.ts` (grant-scope
  guard), `src/app/(frontend)/app/library/page.tsx`
  (grant-scope guard), `src/app/api/cron/weekly-digest/route.ts`
  (per-org try/catch + `digestsFailed`),
  `src/app/(frontend)/portal/students/[id]/page.tsx`
  (Karachi buckets + caption),
  `src/app/globals.css` (light success/muted tokens),
  `tests/access-rules-coverage.test.ts`,
  `tests/rate-limit-presets.test.ts`,
  `tests/format-date.test.ts`, `README.md`.

### Demo logins (unchanged)

- Sandbox super admin `admin@local.test` / `Admin1234!` (local only).
- `manager@demo-institute.example`, `teacher@demo-institute.example`,
  `sara@demo-institute.example`, `rivera@example.com` — password
  `Demo1234!` for all seeded accounts.

### 5-minute click-through (supervisor demo)

1. Student: sign in as Sara → welcome tour → Skip → Today → start a
   5-question practice session (keyboard only: `1`–`4` + Enter) →
   summary → Mistakes → Try again. Shrink to 375px: no overflow.
2. Teacher: sign in as the teacher → Needs attention → class page →
   Heatmap tab → click a cell → Sheet → "Assign this topic" →
   Sara sees it on Today → Sara's profile: chart (dashed mastery
   line), sessions, mistakes, private note.
3. Org admin: sign in as the manager → onboarding checklist →
   Settings (seats panel) → Invites (resend/revoke) → CSV wizard
   (1 good + 1 bad row → Preview → Send) → Audit log shows the
   invite + class rows.
4. Super admin: sign in at `/admin` → Overview (charts, seats,
   expiring grants, signups) → Create organization wizard →
   content-preview → Import questions (template → preview →
   confirm → upsert re-run).
5. Hardening spot-checks: `/api/health` returns ok; wrong password
   5 times locks the account for 15 minutes; a student opening
   `/api/questions` directly never sees an answer key, including
   inside multi-part `parts`.

### Where the next run continues (Phase 6)

Stop point: end of Phase 5, everything building and green
(typecheck clean, 224/224 Vitest across 20 files, 18/18 e2e,
production build passes, verify:services Database PASS).
Environment: PostgreSQL 16 running, migrations applied (latest
20261207_224219), seed loaded, super admin bootstrapped; if the
VM was replaced, reinstall PostgreSQL 16, recreate role/database
`elite`, run `printf 'y\n' | npm run migrate` + `npm run seed`
with the `DATABASE_URI=postgresql://elite:elite@localhost:5432/
elite_exam_prep` override, and re-run
`scripts/bootstrap-super-admin.ts` — the sandbox `.env` still
has no `SUPERADMIN_*` vars; never edit `.env`. A warm dev server
on `http://localhost:3000` with the local override (and the test
`CRON_SECRET` from `playwright.config.ts`) is required for e2e;
cold route compiles exceed 20s on this box. Phase 6 per the
brief: landing page rebuild (hero, Sign in / For institutes, real
Today screenshot from the running app, three feature sections
with screenshots, three-step How it works, FAQ, footer, privacy +
terms pages), favicon, Open Graph image, per-route titles,
150–200ms transitions on dialogs/feedback only. Phase 1/2
screenshots are stale and must be retaken. Still pending on the
user's side (NOT sandbox work): migrate + seed from their own
machine against Neon; Cloudinary + Brevo credentials before the
real pilot. Do not claim the live site works. Do NOT start Phase
6 without a fresh coordinator brief.

## Six-phase upgrade (2026-12-07) — Phase 6 DONE, project complete

Phase 6 scope: landing page and polish ONLY, run in PARALLEL with
quality gates: two worker streams (A: landing rebuild + content
pages; B: screenshots, favicon/OG, transitions audit + final sweep)
under one coordinator, with tight file ownership per stream. Shared
files (`src/lib/*`, validation, migrations, e2e, UI primitives,
AppShell, layout, globals.css) were coordinator-only. No new product
features were built and no schema change was needed: no new
migration, no existing migration edited, no new dependencies. The
backend was NOT rebuilt. The coordinator restored the sandbox
environment first (the VM had no PostgreSQL: installed
postgresql-16 from the local apt cache with dpkg, started the
cluster with pg_ctlcluster, created role/database `elite`,
migrated, seeded, bootstrapped the super admin) and established
the baseline before fanning out. README.md updated (landing page
section); `.env.example`/`DEPLOY.md` needed no changes (no new env
vars).

### What was built

1. **Landing page rebuild** (Stream A): `/` recomposed from new
   `landing-*` components on the Phase 1 tokens (indigo 600,
   1200px max width, dark-mode clean, 375px clean) — header with
   wordmark, For institutes anchor, Sign in and real theme toggle;
   hero with honest one-sentence description, Sign in / For
   institutes actions, invite-only note and the real Today
   screenshot; three feature sections, each with a real
   screenshot (server-side marking; teacher insight; run by your
   institute); three-step How it works stating plainly there is
   no public sign-up and no contact form/pricing was invented;
   six-question FAQ with only true answers; footer (Privacy,
   Terms, Sign in — no `/admin` link anywhere, grep-verified).
   `force-dynamic` dropped from `page.tsx` (see caveat below).
   Privacy + Terms pages with honest plain wording from README +
   `src/lib/email.ts` + `src/lib/grants.ts` (invite-only, roles,
   PostgreSQL storage, Cloudinary-when-configured otherwise local
   disk, Brevo-when-configured otherwise logged, no payments, no
   advertising; no invented address/DPO/retention claims).
   Metadata-only title/description edits on login,
   forgot-password, reset-password, verify, accept-invite,
   forbidden and not-found.
2. **Screenshots, favicon, OG** (Stream B): four REAL screenshots
   captured from the running app with seeded demo data at
   1280×800 via Playwright + Chromium headless shell (Sara Today,
   unanswered question screen, teacher heatmap, super-admin
   overview), shipped as `public/landing/*.png` and wired into
   the landing page. Favicon replaced with a VALID ICO (magic
   `00 00 01 00`, 32×32 PNG payload, indigo rounded square + "E",
   drawn programmatically, served from `public/` only, 200 +
   `image/x-icon`, zero 404s). `public/og.png` 1200×630 built
   from the real Today screenshot with an opaque indigo title
   band. Aria wiring fixes (missing `aria-describedby`/error ids)
   in ForgotPasswordForm, ResetPasswordClient, AcceptInviteForm.
3. **Coordinator integration** (shared files only): root metadata
   in the frontend layout (title template `%s | Elite Exam Prep`,
   description, `metadataBase` from `APP_URL` with localhost
   fallback, openGraph + Twitter cards pointing at `/og.png`);
   Sheet open/close durations 300/500ms → 200/200ms (Dialog was
   already 200/150ms, in range; toasts have no repo duration
   token — none invented); dark-mode auth-card fix (`bg-white` →
   `bg-card`, `ring-slate-200` → `ring-border`) in the five auth
   page wrappers Stream B reported; landing screenshot aspect
   1280×720 → 1280×800 to match the delivered PNGs; header
   `whitespace-nowrap` so "Sign in" no longer wraps at 375px
   (found by the coordinator's visual read of the 375px shot).
   New e2e landing journey (see below).

### Bugs found and fixed during Phase 6 (coordinator)

1. **Dark-mode auth cards stayed white.** The five auth page
   wrappers used `bg-white … ring-slate-200` while labels/inputs
   used dark tokens — labels near-invisible in dark mode.
   Fixed with token classes; re-probed live (card no longer
   `rgb(255,255,255)` in dark mode at 375px).
2. **Sheet animations out of range.** `sheet.tsx` closed in
   300ms and opened in 500ms; now 200ms both ways per the brief.
3. **Header "Sign in" wrapped at 375px.** Fixed with
   `whitespace-nowrap` + tighter mobile padding; re-probed (one
   line, no overflow).
4. **Screenshot aspect mismatch.** `LandingScreenshot` declared
   1280×720 for 1280×800 PNGs; corrected to 1280×800. No squash
   had been observed, but the declared ratio was wrong.

### How it was tested (exact counts, all run)

- Baseline before streams: typecheck clean, 224/224 Vitest,
  production build passes, `/api/health` ok.
- Per-stream: typecheck clean + 224/224 Vitest + build clean
  for each stream (Stream A 375px/dark 2/2 with broken images —
  assets had not landed yet; Stream B typecheck/test/build
  clean, asset checks run).
- Combined (coordinator, after all fixes): `npm run typecheck`
  clean; `npm test` **224/224 across 20 files**; `npm run build`
  clean (production build, proxy listed as Middleware; OG tags
  verified in served HTML: absolute `og:image` URL via
  `metadataBase`, 1200×630).
- `npm run test:e2e`: **19/19** on `http://localhost:3000`
  with a warm dev server (18 existing + 1 new Phase 6 landing
  journey: hero + features + FAQ + footer visible, zero
  `/admin` links, all four screenshots `naturalWidth > 0`,
  Sign in → Sara signs in → Today). One journey failure during
  development was a test-selector bug (Next.js rewrites `<Image>`
  src to `/_next/image?url=…`); fixed by selecting on alt text.
  E2E cleanup verified afterwards: 1 `e2e-student-*` row,
  suspended; Demo Institute back to 3 active students.
- Coordinator temp probes (specs deleted after running;
  screenshots kept under
  `~/workspace/elite-exam-prep-phase6-shots/`): visual probe
  **1/1** (375px light + dark, no overflow, all images loaded,
  login card not white in dark mode); header probe **1/1**.
  The coordinator visually read the 375px landing screenshot:
  real app screenshots render, copy honest, no overflow.
- Asset checks: favicon magic bytes + 32×32 + served 200;
  `og.png` 1200×630; all four landing PNGs 1280×800.
- `npm run verify:services` with the local override: Database
  PASS, Cloudinary SKIPPED, Brevo SKIPPED.
- Server log across the final runs: 0 Slot errors, 0
  QueryErrors (the one "forced client error" line is the Phase 5
  Sentry journey's intentional error).
- Lighthouse was NOT run (no binary in the sandbox; only the
  Chromium headless shell) — no scores claimed, same as Phase 5.

### What is NOT done / untested — whole-upgrade remainder list

Carried forward honestly from Phases 3–5 plus Phase 6:

- Digest catch path (one org throwing) is code-reviewed only;
  no failing org was staged. The `/app/library` page's
  grant-scope guard is likewise code-reviewed only — the live F2
  probe covered the API route. Login auto-unlock after the
  15-minute lock was not waited out (config pinned by test).
- `canAccessOrgRow` / `canAccessOwnRow` /
  `canStudentReadAssignment` remain unused helpers.
  `canStudentReadAssignment` returns `true` for any
  orgAdmin/teacher with no org/class check and must NOT be wired
  in as-is.
- Proxy expired-token case left as-is (JWT validation in the
  proxy would need `jose` or hand-rolled HMAC — wrong
  risk/benefit; layouts already redirect safely).
- Maths symbol toolbar is 17 Tab stops (not a trap; toolbar
  arrow-key pattern is follow-up work). `/portal/classes` list
  has no per-class links (reachable via home card / Cmd+K).
- Lighthouse never run; no Performance/Accessibility scores
  claimed. 60-student heatmap load unmeasured. No real screen
  reader was available (aria verified via DOM/live-region checks
  only). Admin views' dark-mode/375px rendering untested
  (Payload theme vars). Sentry not exercised (no DSN; inertness
  proven). Onboarding dismissal + tour "seen" still
  localStorage-only. Weakest-topic class-name join and audit
  actor/IP NULL for Local API writes remain as logged in
  Phase 4.
- The `parts` field rule hides `parts` from students at the
  Payload layer; any future server read of questions WITHOUT
  `overrideAccess` in student context would lose part text —
  all current reads use `overrideAccess` (verified by grep).
- **Layout-level `force-dynamic`.** The frontend layout still
  exports `force-dynamic`, so `/`, `/privacy` and `/terms` render
  dynamically despite Stream A dropping the export from
  `page.tsx`. Removing it needs a per-route audit (auth pages
  read cookies/search params) and was deliberately left alone;
  it costs static prerendering, not correctness.
- Summary-page `motion-safe:duration-300` zoom animation left
  as-is (page content, not a dialog; capping it was out of
  scope and it does not gate navigation).
- Screenshot honesty notes: Stream B recaptured all four shots
  with only the Next.js dev-indicator chrome hidden via CSS;
  app UI was not altered. The OG image carries a graphic title
  band over the real screenshot. One extra unanswered
  `practiceSessions` row for Sara exists from the screenshot
  capture (seeded demo data, harmless, resumable by design).
- Desktop widths beyond the 1200px container were not probed
  beyond responsive construction; only 375px was probed live in
  Phase 6 (desktop screenshots are the 1280×800 captures).

### Services exercised vs code-only

- Exercised: local PostgreSQL 16 only (migrate, seed, all
  journeys, probes). Everything else is code waiting for
  credentials: Neon (sandbox Postgres TCP blocked; migrate/seed
  against Neon still pending on the user's machine), Cloudinary
  (local-disk fallback), Brevo (console-log fallback; no email
  sent), Sentry (unset; inertness proven), AI provider (unset;
  AI buttons hidden).

### Files changed (Phase 6)

- Stream A (new): `src/components/landing-header.tsx`,
  `landing-hero.tsx`, `landing-features.tsx`,
  `landing-how-it-works.tsx`, `landing-faq.tsx`,
  `landing-footer.tsx`, `landing-screenshot.tsx`;
  `src/app/(frontend)/privacy/page.tsx`,
  `src/app/(frontend)/terms/page.tsx`; edited:
  `src/app/(frontend)/page.tsx`, metadata-only edits in
  `login`, `forgot-password`, `reset-password`, `verify`,
  `accept-invite` pages, `forbidden.tsx`, `not-found.tsx`.
- Stream B (new): `public/favicon.ico` (replaced),
  `public/og.png`, `public/landing/today.png`,
  `practice.png`, `heatmap.png`, `overview.png`; edited:
  `src/components/ForgotPasswordForm.tsx`,
  `ResetPasswordClient.tsx`, `AcceptInviteForm.tsx`.
- Coordinator-only: `src/app/(frontend)/layout.tsx` (root
  metadata + OG/Twitter), `src/components/ui/sheet.tsx`
  (durations), the five auth page wrappers (dark-mode cards),
  `src/components/landing-screenshot.tsx` (aspect),
  `src/components/landing-header.tsx` (nowrap),
  `e2e/phase6-landing.spec.ts` (new journey), `README.md`,
  `ITERATION_LOG.md` (this section).
- No GitHub push, no Vercel touch, no `.env` edit, no secrets
  printed/stored.

### Demo logins (unchanged)

- Sandbox super admin `admin@local.test` / `Admin1234!` (local only).
- `manager@demo-institute.example`, `teacher@demo-institute.example`,
  `sara@demo-institute.example`, `rivera@example.com` — password
  `Demo1234!` for all seeded accounts.

### 5-minute click-through (supervisor demo)

1. Landing: open `/` → hero with the real Today screenshot →
   feature sections → FAQ → Privacy/Terms → Sign in.
2. Student: sign in as Sara → welcome tour → Skip → Today →
   start a 5-question practice session (keyboard only: `1`–`4` +
   Enter) → summary → Mistakes → Try again. Shrink to 375px: no
   overflow.
3. Teacher: sign in as the teacher → Needs attention → class page
   → Heatmap tab → click a cell → Sheet → "Assign this topic" →
   Sara sees it on Today → Sara's profile: chart (dashed mastery
   line), sessions, mistakes, private note.
4. Org admin: sign in as the manager → onboarding checklist →
   Settings (seats panel) → Invites (resend/revoke) → CSV wizard
   (1 good + 1 bad row → Preview → Send) → Audit log shows the
   invite + class rows.
5. Super admin: sign in at `/admin` → Overview (charts, seats,
   expiring grants, signups) → Create organization wizard →
   content-preview → Import questions (template → preview →
   confirm → upsert re-run).
6. Hardening spot-checks: `/api/health` returns ok; wrong password
   5 times locks the account for 15 minutes; a student opening
   `/api/questions` directly never sees an answer key, including
   inside multi-part `parts`.

### What remains outside the sandbox (user-side checklist)

The six-phase upgrade is complete and verified locally. Nothing
further can be finished from the sandbox. Before the pilot, the
user must:

1. **Migrate + seed against Neon from their own machine**
   (`npm run migrate`, then `npm run seed`, with their Neon
   `DATABASE_URI` in the local `.env`) — until then the live site
   reaches Neon but has no tables and login cannot work. If they
   ran migrate/seed against the pre-upgrade schema, run
   `npm run migrate` again so migrations `20261207_214245`,
   `20261207_224219`, and `20261208_185053` (Sprint 2) apply.
2. **Push the final code to GitHub** (`pakzin/eliteexamprep`) —
   needs the user's approval for that specific push; the sandbox
   tree and GitHub history have diverged, so compare before
   pushing. Then Vercel redeploys automatically.
3. **Add Cloudinary + Brevo credentials** (Vercel env vars)
   before the real pilot — uploads do not persist on Vercel's
   local disk and invite/reset emails will not send without
   Brevo.
4. **Change the demo passwords** (`Demo1234!`) before any real
   use, and rotate the Vercel `PAYLOAD_SECRET`/`CRON_SECRET` if
   they were ever shared.
5. Optional, later: Sentry DSN, AI provider key (AI hints stay
   hidden until one is set), real GitHub curriculum repo URL for
   the seed import.

End of the six-phase upgrade. Everything builds, typechecks, and
passes: 224/224 Vitest across 20 files, 19/19 Playwright journeys,
production build clean.

## Sprint 2 — Pilot feature gaps (2026-12-08) — DONE, stopped at a clean boundary

Scope: the 8 Sprint 2 items in `SPRINT_PLAN.md` only. Security work stayed
parked in Sprint 4. No stack change, no GitHub push, no Vercel touch, no
credentials asked for or used. Coordination: 3 parallel worker streams with
tight file ownership, sequential integration (typecheck + tests after each
merge), coordinator-owned shared files, schema change, digest fix, wizard
theming fix, `force-dynamic` audit, combined verification, and this log.

Baseline (coordinator, before streams): local PostgreSQL 16 restored
(cluster started, role/database `elite`/`elite_exam_prep`), all migrations
applied, seed run, super admin bootstrapped (`admin@local.test`). Typecheck
clean, 224/224 Vitest across 20 files, production build passes. The 19/19
e2e baseline is the Phase 6 count; it was not re-run before streams began.

### Schema change (coordinator-only, exactly one migration)

`20261208_185053` adds `users.ui_preferences` (jsonb), created with
`npm run migrate:create` and applied locally. It backs per-user UI
preferences (tour seen, checklist dismissed). No existing migration was
edited. The field's access is owner + superAdmin only. The user-side
migrate step must pick this migration up too (see the checklist below).

### Stream A — 60-student heatmap measurement, per-class links, weakest-topic fix

Built/fixed:
- Per-class links on `/portal/classes`: each class name now links to
  `/portal/classes/[id]`. Verified by temp probe (0 links before, 1 after)
  and by new e2e journey. Keyboard-reachable, 375px/dark clean.
- Weakest-topic fix: `attention-weakest-topics.tsx` now scopes by class id
  via new dependency-free `src/components/portal/weakest-topic.ts`
  (`membersOfClass`, `weakestTopic`), replacing the class-name join. New
  `tests/weakest-topic.test.ts`, 7 tests including the same-name-classes
  regression case.
- 60-student measurement (throwaway org `Heatmap60 Throwaway`, 3 grants
  seat limit 100, 1 class, 60 students, 1,440 attempts, via superAdmin
  Local API from a temp script under `/tmp`, deleted afterwards):
  the 3-student page was equally slow on the warm dev server under
  parallel-stream contention (rows visible 10–21s), and the 60-student
  page showed rows in 12.3s / 18.5s / 19.6s, cell click to Sheet ~1.0s,
  body 809,039 bytes vs 112,573 bytes for 3 students. Conclusion: no
  heatmap fix was made — the numbers do not isolate the heatmap as the
  bottleneck, and `heatmap-grid.tsx` was left untouched. Cleanup verified
  (1,440 attempts, 61 users, 1 class, 3 grants, 1 org, 71 audit rows
  deleted; Demo Institute back to its seeded students).
- Coordinator also added `classIds: string[]` to `PortalStudentReport`
  (`src/lib/portal-report.ts`) so membership checks use ids.

Not done by Stream A: no document-weight/attempt-limit optimisation
(proposed only if production timing proves the heatmap slow — not
justified by dev numbers alone).

### Stream B — Onboarding/tour persistence + importer preview columns

Built/fixed:
- New route `GET`/`PATCH /api/app/preferences` (no id parameter; ownership
  from the session user; 401 unauthenticated; PATCH validated with
  `uiPreferencesSchema`, merged via route-local `merge.ts`, defensive
  against non-object/corrupt stored values). `account-welcome-tour.tsx`
  and `onboarding-checklist.tsx` load/persist through it, with
  localStorage only as fallback when the server write/read fails, plus
  render gating (null until preferences load, 5s fallback timer).
- Importer preview now includes `commandWord`, `skills`, and
  `estimatedMinutes` per row (`ImportQuestions.tsx` shows the three new
  columns with empty-state wording); confirm mapping already carried the
  fields — verified created rows carry them.
- Tests: `tests/ui-preferences.test.ts`, 9 tests. Temp Playwright
  probes 3/3 (API auth/validation/isolation; importer live UI with
  throwaway questions deleted afterwards; cross-context persistence
  proof with a throwaway student and fresh browser contexts; 375px/dark
  checklist probe). Cleanup verified (0 active `e2e-student-*`, 0 active
  `stream-b-*`, Demo Institute back to 3 active students, 0 throwaway
  questions; Sara's/manager's pre-existing `tourSeen: true` values were
  captured and restored).
- Observation: Demo Institute's onboarding checklist never renders (all
  steps done from live counts) — dismissal is exercisable via Rivera's
  org or a fresh org. Journey 1 needs a generous timeout on this box
  (it passed at a 240s timeout after a 90s cold-compile failure —
  environment timeout, not a code failure).

Not done by Stream B: flash under a deliberately stalled response not
simulated; tour dark-mode rendering not separately probed; full e2e
suite not re-run by the stream (coordinator ran it).

### Stream C — Maths toolbar keyboard pattern + admin dark/375px sweep

Built/fixed:
- Toolbar keyboard pattern in `src/components/MathInput.tsx` only
  (roving tabindex, per-instance state): 1 Tab stop to enter, ArrowRight/
  ArrowLeft with wrap, Home/End, Escape returns focus to the input, no
  trap, focus ring from the existing Button styles. Tab-stop counts
  proved by temp Playwright probes: **before 18** (the brief said 17;
  the `SYMBOLS` array has 18 entries — verified in code and DOM),
  **after 1**. After-probe 1/1 passed (arrow navigation, wrap, Home/End,
  focus ring, Enter/Space insert, Escape, Shift+Tab exit, mouse-click
  insertion unchanged, KaTeX preview renders). No new Vitest file: the
  focus logic is React/DOM state, not extractable as pure code without
  importing the component chain into the node-env tests suite.
- Admin sweep: every Payload admin view probed at 375px in light + dark
  (`/admin/login`, `/admin`, `/admin/overview`, Users/Organizations/
  Questions lists, `/admin/import`, `/admin/create-organization`,
  `/admin/content-preview`, user edit form). No page-level horizontal
  overflow in either theme; list tables scroll inside their wrappers
  (Payload's designed behaviour). `AdminLogo.tsx`/`AdminIcon.tsx` left
  byte-identical — no defect proven in them. No change proposed or
  needed in `payload.config.ts` (`admin.theme` already defaults to
  `'all'`, user toggle works).
- Coordinator applied Stream C's exact wizard proposal:
  `src/components/admin/org-wizard-form.tsx` now uses Payload theme
  vars (`--theme-elevation-0`, `--theme-border-color`,
  `--theme-elevation-600`, `--theme-error-500`, `--theme-success-500`
  / `--theme-warning-500` with fallbacks) instead of hardcoded light
  colours for inputs, buttons, help/error text, and review callouts.
  Verified by the new dark-mode e2e journey (input background is not
  white in dark mode).

Cannot change (honest): Payload's own chrome (nav shell, list tables,
edit forms, meta strip, Account theme toggle) cannot be restyled from
app code — theming is limited to `admin.theme`, the graphics
components, and theme vars in custom views; there is no app-level CSS
hook into the admin bundle.

Not done by Stream C: no real screen-reader pass (unavailable in the
sandbox); toolbar inside the session runner incl. multi-part questions
not separately probed (same component, per-instance state); disabled-
toolbar arrow behaviour not probed; content-preview with actual
unpublished items not probed (seed has none); desktop widths not
probed.

### Coordinator-owned fixes and audit

- Digest name-join fix: `src/app/api/cron/weekly-digest/route.ts` used
  `s.classes.includes(c.name)` — the same class-name-join bug Stream A
  fixed on the portal home. Changed to `s.classIds.includes(c.id)`
  using the new `classIds` field. Exercised live by the existing
  weekly-digest e2e journey (25/25 run).
- `force-dynamic` audit: removed the layout-level
  `export const dynamic = 'force-dynamic'` from
  `src/app/(frontend)/layout.tsx`. Audit: exactly 5 pages lacked their
  own export (`/`, `/privacy`, `/terms`, `/verify`, `/reset-password`),
  none reads session/cookies/searchParams server-side, and
  verify/reset-password wrap their `useSearchParams` client components
  in Suspense; every `/app` and `/portal` page/layout and the
  login/forgot-password/accept-invite pages keep their own
  `force-dynamic`. Build route table confirms: `/`, `/privacy`,
  `/terms`, `/verify`, `/reset-password` are now static (○);
  `/app`, `/portal`, `/login`, `/forgot-password` stay dynamic (ƒ).
  Full e2e re-run after the change: 25/25.

### Combined verification (all run, exact counts)

- `npm run typecheck`: clean.
- `npm test`: **240/240 Vitest across 22 files** (224 baseline + 7
  weakest-topic + 9 ui-preferences).
- `npm run build`: clean production build; route table as above.
- `npm run test:e2e` on `http://localhost:3000` with a warm dev server
  (local PostgreSQL override, test-only `CRON_SECRET`): **25/25
  Playwright journeys in one run (6.5m)** — the 19 existing journeys
  plus 6 new Sprint 2 journeys in `e2e/sprint2.spec.ts`: per-class link
  → class page; tour dismissed → reload → still dismissed → fresh
  login → still dismissed; checklist dismissed → reload → still
  dismissed → fresh login → still dismissed; toolbar arrow-key
  navigation (1 Tab stop, wrap, Escape); importer preview shows the
  three new columns and they survive import (commandWord `calculate`,
  skills `algebra;addition`, `3 min`); wizard inputs follow the dark
  admin theme. Two test-authoring mistakes found and fixed during the
  run (strict-mode heading match; `skills` REST shape is
  `[{id, skill}]`, not plain strings) — both were test bugs, not app
  bugs. Full-suite re-run after fixes: 25/25.
- `npm run verify:services` (local override): Database PASS,
  Cloudinary SKIPPED, Brevo SKIPPED.
- Cleanup verified after the runs: 4 `e2e-student-*` rows, all
  suspended; Demo Institute back to exactly 3 active students
  (Sara, Liam, Maya); 0 throwaway Sprint 2 questions.
- 375px + dark-mode + keyboard re-checks: covered by the new journeys
  and Stream C's 18 screenshots under
  `~/workspace/sprint2-admin-shots/` (light/dark pairs for login,
  overview, users/organizations/questions lists, import,
  create-organization, content-preview, user edit).

### What is NOT done / untested (Sprint 2 remainder)

- 60-student heatmap: measured only on the dev server under contention;
  production timing unproven. No fix made, deliberately.
- Digest catch path: still code-reviewed only (Sprint 3 item).
- Tour flash under a deliberately stalled preferences response: not
  simulated. Toolbar in the multi-part session runner, disabled-toolbar
  arrows, admin content-preview with unpublished items, and desktop
  admin widths: not probed. No real screen reader; Lighthouse not run.
- Onboarding/tour "seen" for users created before this change: they
  start with `tourSeen: false` / `onboardingDismissed: false` until
  they dismiss once — expected, not a bug.
- Sprint 3 items (digest staged failure, library guard live probe,
  login auto-unlock waited out, Lighthouse, screen reader, Sentry
  exercised) and Sprint 4 security items were not started.

### Services exercised vs code-only

Exercised: local PostgreSQL 16 only. Code-only (no credentials, not
claimed): Neon, Cloudinary, Brevo, Sentry, AI provider. The live site
was not checked or claimed in this sprint.

### Files changed (Sprint 2)

- New: `src/migrations/20261208_185053.ts` (+ JSON snapshot),
  `src/components/portal/weakest-topic.ts`,
  `src/app/(frontend)/api/app/preferences/route.ts`,
  `src/app/(frontend)/api/app/preferences/merge.ts`,
  `tests/weakest-topic.test.ts`, `tests/ui-preferences.test.ts`,
  `e2e/sprint2.spec.ts`.
- Modified: `src/collections/Users.ts` (uiPreferences field),
  `src/lib/validation.ts` (uiPreferencesSchema),
  `src/lib/portal-report.ts` (classIds),
  `src/components/portal/attention-weakest-topics.tsx`,
  `src/app/(frontend)/portal/classes/page.tsx` (per-class links),
  `src/components/account-welcome-tour.tsx`,
  `src/components/portal/onboarding-checklist.tsx`,
  `src/components/admin/ImportQuestions.tsx`,
  `src/app/(frontend)/api/app/questions/import/route.ts`,
  `src/components/MathInput.tsx` (toolbar keyboard pattern),
  `src/components/admin/org-wizard-form.tsx` (theme vars),
  `src/app/api/cron/weekly-digest/route.ts` (id-based class scoping),
  `src/app/(frontend)/layout.tsx` (force-dynamic removed).
- No other files changed. No temp seed data, probe specs, or temp
  scripts left in the repo.

### Demo logins (unchanged) and 5-minute click-through

Logins (seeded demo password `Demo1234!`, super admin
`admin@local.test` / `Admin1234!`): student
`sara@demo-institute.example`, teacher
`teacher@demo-institute.example`, orgAdmin
`manager@demo-institute.example`, independent teacher
`rivera@example.com`.

1. (1 min) Sign in as Sara → Today → start practice (Calculus, 5
   questions) → on a text question, Tab once into the symbol toolbar,
   arrow to a symbol, Enter to insert, Escape back to the input.
2. (1 min) Finish the session → summary → Mistakes → note the spaced
   review due items.
3. (1 min) Sign in as the teacher → Classes → click a class name →
   class page Heatmap tab → click a cell for the detail Sheet.
4. (1 min) Portal home → weakest-topic card (scoped by class id) →
   Students → a student profile.
5. (1 min) Sign in as Rivera → Settings → "Get set up" checklist →
   Dismiss → reload → still dismissed (server-persisted). Super admin:
   `/admin/import` → upload the CSV template with commandWord/skills/
   estimatedMinutes → Preview shows the three columns → Confirm.

### Where to continue

Sprint 3 (reliability and measurement) per `SPRINT_PLAN.md`. Before
any pilot: the user-side checklist below — note migration
`20261208_185053` joins `20261207_214245` and `20261207_224219` in
the re-run-`npm run migrate` instruction. A fresh zip + GitHub push
need the user's approval for that specific push (unchanged rule).

## Paper OCR — extract questions from past papers (2026-12-08)

Built at the user's direct request on 2026-12-08, superseding the
earlier division of work under which OCR/file extraction was
partners' scope. The AI study assistant remains partners' scope and
is unchanged.

What was built:
- `src/lib/ocr-parser.ts` — pure parsing: clean OCR text (ligatures,
  hyphen breaks, page furniture), split into numbered questions,
  (a)/(b) parts, `[n]` / `[Total: n]` marks, command words, MCQ
  options, confidence score + reasons, mark-scheme answer extraction
  and application, and conversion to the importer/seed JSON shape.
- `src/lib/ocr-engine.ts` — browser-only extraction: pdfjs-dist text
  layer first, Tesseract OCR fallback per scanned page, images OCR'd
  directly. Both libraries load dynamically and fetch workers /
  language data from a CDN at runtime; no key, no new env var.
- `src/components/admin/OcrImport.tsx` at `/admin/ocr` (registered in
  `payload.config.ts`, linked from `/admin/import`): source step
  (file / paste / sample), mark-scheme paste, per-question review and
  edit (stem, parts, topic, answer type, correct answer, marks,
  difficulty, command word, skills, estimated minutes, MCQ options,
  confidence + raw text), Download/Copy JSON, Save to the `questions`
  schema via the existing super-admin-only import route (upsert by
  slug), and a paste-JSON-direct preview/confirm section.
- No new collection and no migration: extracted questions are saved
  into the existing `questions` collection, whose access rules
  (superAdmin-only create/update) already cover the save route.
- `tests/ocr-parser.test.ts` — 15 tests: cleaning, splitting,
  parts/marks, MCQ options, command words, mark-scheme answers,
  JSON shape and row validation.

What was tested, in this run: `tsc --noEmit` clean; Vitest
255/255 across 23 files (240/240 before, +15 OCR tests); production
build (see below). The parser was run against its own sample paper
in tests (3 drafts: single, multi-part, MCQ). NOT exercised: real
OCR in a browser (no scanned PDF was OCR'd end to end in this run —
Tesseract's CDN language-data load and pdfjs-dist's CDN worker were
not fetched), the `/admin/ocr` page in a live browser, or saving an
OCR row against a live database. The paste-text + sample path is the
part that works with no network dependency beyond the page itself.
Before a pilot, open `/admin/ocr` on the live site, run the sample,
then a real past-paper PDF, and save one reviewed question.

Pushed and deployed 2026-12-08: snapshot push of 299 UTF-8 files to
`pakzin/eliteexamprep` main, commit `89552b29` (6 binary images and
the deleted `SignOutButton.tsx` excluded, as in previous pushes; the
GitHub copies remain). Vercel deployment `dpl_HpEz9FU4J9oYxYZ33UkzK9RLLZBc`
from that commit reached READY; `/api/health` and `/admin/ocr` both
return HTTP 200. The OCR view itself has still not been opened
signed in as a super admin, and no real paper has been OCR'd live —
that check is still open.

## OCR UI polish + study-paper bridge (2026-12-08)

At the user's request ("better UI, implemented where needed; place
objects where they need to be"), the OCR view was polished and wired
into the places super admins actually work from:

- Drag-and-drop paper upload with a file chip and Clear, a 3-step
  indicator (Source → Review → Save), a progress bar during
  extraction, live "Still needed" warnings on each review row, and
  the save/download/copy actions repeated at the top of the review
  list so they are reachable without scrolling.
- A Content tools card on the admin overview (`/admin/overview`)
  linking to `/admin/ocr`, `/admin/import`,
  `/admin/import-learning-content`, `/admin/content-preview` and
  `/admin/create-organization`.
- OCR → interactive screens: `ocrRowsToPaperDocument` in
  `src/lib/ocr-parser.ts` converts reviewed rows into a `paper`-kind
  `elite-exam-prep/learning-content` v1 document, downloadable from
  the OCR view and importable at `/admin/import-learning-content`;
  placement under subject/lecture is the import route's existing
  `resolvePlacement` (exam/subject names matched to the curriculum).
  Paper documents carry no answer keys; marking stays in the
  `questions` collection.

Verified this run: `tsc --noEmit` clean, Vitest 257/257 across 23
files (255 before, +2 paper-document tests, validated through
`validateLearningContent`), production build passes. NOT exercised:
the polished view in a live browser, or a real OCR → paper import
end to end. The JSON-schema question was answered from the code:
yes — quizzes, notes, lectures and papers are already JSON documents
in Payload (`learningContents`, schema v1 in
`src/lib/learning-content.ts`), rendered interactively at
`/app/study` (quiz runner with server grading, lectures/notes with
completion tracking); see the README study-content section.

## Grouped navigation: main tabs, sub-options on demand (2026-12-08)

At the user's request ("only show main tabs, then their sub
options; not overwhelming"), the student app and teacher portal
shells were simplified to grouped navigation:

- `src/lib/nav.ts` (new, pure + tested): section-root exact
  matching for `/app`/`/portal`, prefix matching below, active-main
  and active-sub resolution, and flattening for search.
- `AppShell`: the sidebar, mobile sheet and bottom tab bar show
  main tabs only (a chevron marks tabs that have sub-options); the
  active main tab's sub-options render as one secondary pill bar
  under the header. Cmd/Ctrl+K still lists every sub-option.
- Student mains: Today · Learn (Study, Library) · Practice (New
  session, Mistakes, Bookmarks) · Profile. Bottom bar is the same
  four tabs.
- Portal mains: Overview · Classes (Classes, Students) · Teaching
  (Assignments, Progress, Content) · Manage for orgAdmins
  (Teachers, Invites, Audit log, Settings). Teachers keep
  Overview/Classes/Teaching with no Manage tab, as before; the
  Overview label replaces "Needs attention" in the tab only.

No hrefs changed and no page was moved, so existing flows and
direct links keep working. Verified: `tsc --noEmit` clean, Vitest
263/263 across 24 files (+6 nav tests), production build passes.
NOT exercised: the grouped shell in a live browser (sidebar,
sub-tab bar and bottom bar on mobile widths).

## AI Tutor front end (student-facing only) (2026-12-08)

Built to TUTOR_REQUIREMENTS.md (user questionnaire): fully
personalized preparation and assistance, English only, front end
now with the AI key to come later, super-admin-only exam setup
(existing grants), context-dependent help (quiz: hints only;
lecture/notes: full explanations), no teacher view this round.

Built:
- `src/lib/tutor.ts` — pure guidance logic: ordered "do this
  next" list from weakest topic (reusing recommendNextTopic),
  due reviews, unresolved mistakes (reusing computeMistakes),
  assignments (reusing assignmentStatusForStudent) and an
  in-progress session; plus the chat context framing. 10 tests.
- `/app/tutor` — server page loading guidance scoped to the
  student's live grants, rendering the guidance panel and the
  chat UI. Tutor main tab added to the student layout
  (Today, Learn, Practice, Tutor, Profile) with one additive
  AppShell icon mapping.
- `TutorChat` client component — message list, input, suggested
  prompts, quiz/lecture context picker; with no key it shows
  only the not-configured notice and never fabricates an answer.
- `POST /api/app/tutor/chat` — thin, Zod-validated, student-only,
  grant-scoped (a named topic must belong to a granted subject),
  daily limit mirroring /api/app/ai-hint, calling the existing
  `requestAiHint` gateway function as-is. The route never loads
  question data. Returns 503 with configured:false when no key.

Tested: `tsc --noEmit` clean; Vitest 331/331 across 35 files
(includes 10 new tutor tests); production build passes (exit 0);
Playwright tutor journey 1/1 passed (seeded Sara login, Tutor tab
navigation, guidance panel renders, not-configured notice shown,
chat route returns 503 configured:false — first attempt hit the
known dev hydration/cold-compile race and was made retry-tolerant).

NOT done / untested: the LLM chat was NOT exercised live — no
AI_API_KEY exists, so no provider call was made and no reply was
ever received. Token/latency logging to aiRequests is skipped for
general chat because that collection requires a linked question;
the daily-limit count still reads aiRequests. With a key, replies
follow the existing hint-shaped gateway (short, no final answers);
a full-explanation LLM mode would need a gateway extension in a
follow-up. No teacher view was built (out of scope this round).
No new collection, migration, or env var.

## Sprint 3 — Reliability and measurement (2026-12-08) — DONE except the items logged below

Built (all in the working tree; nothing pushed):
- Digest catch path: the per-org loop was extracted from the
  weekly-digest route into `src/lib/digest-run.ts` (`runOrgDigests`,
  returning `{ orgs, digestsSent, digestsSkippedNoEmail,
  digestsFailed }`); the route now delegates to it with identical
  behaviour. `tests/digest-run.test.ts` (4 tests) stages a failing
  middle org and proves the run continues in order and records the
  failure, plus no-recipient, all-fail and zero-org cases.
- Library grant-scope guard: the page-level where-clause was
  extracted into `src/lib/library.ts` (`buildLibraryWhere`); the
  library page uses it. `tests/library-guard.test.ts` (6 tests)
  proves an ungranted `topic` param is ignored while the granted
  scope clause is kept, and that no grants means no results.
- Login auto-unlock: `src/lib/login-lock.ts` (`LOGIN_LOCK_DEFAULT_MS`
  15 minutes; `loginLockMs()` honours a valid `LOGIN_LOCK_MS`
  override and falls back on invalid values). `Users.lockTime` uses
  it (production default unchanged). `.env.example` documents
  `LOGIN_LOCK_MS` as test-only, never for production.
  `playwright.config.ts` pins `LOGIN_LOCK_MS: '3000'` for e2e.
  `tests/login-lock.test.ts` (4 tests).
- Sentry inertness re-verified: `tests/monitoring-inert.test.ts`
  (4 tests) proves `reportError` returns false with no DSN and
  never calls fetch, rejects an invalid DSN, and reports via a
  stub transport only with a valid DSN. No DSN exists and none was
  asked for or handled.

Tested and how (sandbox, local PostgreSQL 16, fresh
migrate + seed; the 15-minute production lock value itself was
NOT waited out — the mechanism was proven with the test-pinned
3-second window, which is the point of the pin):
- Vitest: Sprint 3 unit proofs pass (see counts in the Sprint 4
  section; full suite 321/321 across 34 files at the end of the
  run, after the Sprint 4 fixes below).
- Playwright `e2e/sprint3.spec.ts` (3 tests, serial): digest 401
  without the secret + healthy run with `digestsFailed: 0`;
  library live probe stages an ungranted subject/topic/question
  via the superAdmin API and proves, as Sara, that the probe text
  is absent on the hand-crafted `?topic=` URL and the unfiltered
  library, the topic dropdown has no ungranted option, and the
  count still renders; lock journey invites a fresh student,
  accepts, makes 5 failed logins, proves the correct password
  still fails while locked, waits, proves it succeeds, then
  suspends the test student to free a Demo Institute seat.
  All 3 passed together in the final targeted re-run (2.4m),
  and in the full-suite run 4 (see the e2e note below).
- Lighthouse 13.7.0, desktop preset, headless shell, against the
  PRODUCTION build (`next start`): `/` Performance 91 /
  Accessibility 100; `/app` (authenticated via cookie) 97 / 100;
  question screen (`/app/practice/session/<id>`) 95 / 100. No
  fixes were needed: all scores are 90+. The only `/` opportunity
  was a 220 ms redirect saving and 30 KiB unused JS (0 ms). A
  dev-server run scored `/app` Performance 63, driven entirely
  by dev artifacts (unminified JS 249 KiB, unused JS 368 KiB,
  770 ms server response); it was re-measured on production
  rather than "fixed" in code.

NOT done or untested:
- Real screen-reader pass: cannot be done from the sandbox; needs
  the user's machine/device. NOT claimed. (A keyboard-only pass
  was proven in an earlier phase; a screen reader was never
  available.)
- Sentry exercised: NOT done — no DSN is configured. Only
  inertness without a DSN is proven (above). No event was ever
  sent to Sentry.
- Lighthouse mobile emulation: NOT run. The mobile preset fails
  in this sandbox with NO_FCP (page did not paint) under the
  Chromium headless shell; the desktop preset runs cleanly.
  Mobile scores are unproven.
- The 60-student heatmap slowness (12–20 s rows, measured in
  Sprint 2) is unchanged and deliberately unfixed; it shows up
  in e2e as a slow/flaky heatmap journey (see below).

## Sprint 4 — Security (2026-12-08) — DONE except item 1 (reverted) and the remainders logged below

Built:
- Item 2, dead helpers: `canAccessOrgRow` and `canAccessOwnRow`
  REMOVED from `src/lib/access-rules.ts` (no call sites in
  `src/`, `scripts/` or `e2e/`; their tests were removed with
  them). `canStudentReadAssignment` was NOT wired in as-is: it
  returned true for every orgAdmin/teacher with no org/class
  check. It was rewritten as `canReadAssignment(actor, assignment,
  scope)` — org check first, then class scope for teachers
  (taught classes) and students (member classes) — and wired
  into the session-build route, which now links a session to an
  assignment only when the student may read that assignment
  (previously org-only). The old over-broad test was replaced
  with scope tests in both access-rules test files.
- Item 3, parts-rule guard: `publicQuestionView` now strips
  per-part `correctAnswer`/`workedSolution` itself while keeping
  part display fields (label/text/marks/hints), so no caller can
  leak part answers by forgetting to strip them — and
  `publicSessionQuestion`, which builds on it, keeps working.
  The `parts` collection field rule and the top-level answer
  field rules in `Questions.ts`, plus the `document` /
  `publishedSnapshot` rules in `StudyContent.ts`, were hardened
  from `role !== 'student'` (true for anonymous readers) to an
  explicit staff allowlist (superAdmin/orgAdmin/teacher).
  `tests/parts-guard.test.ts` (4 tests) pins the field rule, the
  stripping helper, and a source scan requiring every Local API
  questions read in `src/app`, `src/lib` and `src/components`
  to pass `overrideAccess`.
- Item 4, audit actor/IP: new `auditContext(req)` in
  `src/lib/audit.ts` prefers `req.user`, falls back to
  `req.context` audit fields, and `auditContextOption(user,
  headers)` builds the Local API `context` option routes spread
  into writes. All 13 hook call sites (Organizations, Users,
  ExamAccess, Classes, Invites, StudyContent) use it. Context is
  wired from the invites route (create/resend/revoke), the
  user-status route, the create-organization route (org, grant
  and first invite), and the study-import route.
  `tests/audit-context.test.ts` (8 tests) covers precedence,
  fallbacks, nulls and the option round-trip. Seed/system writes
  and the invite-accept flow still record NULL actor/IP honestly:
  the API cannot provide values it does not have (accept runs
  unauthenticated; the created user id is known only after the
  writes that the hooks log).
- Item 5, access-rule re-audit (all 25 collections) and fixes,
  each with tests:
  - G1 invites read: new `staffOrgScopedAccess` helper; students
    get `false` on invites (they must not enumerate pending
    invites org-wide). Acceptance never reads via REST
    (hash-compare + overrideAccess), so nothing breaks.
  - G2 practiceSessions forgery: field-level gates in
    `Practice.ts` — `score`, `maxScore`, `answers`,
    `currentIndex`, `timeLimitSeconds`, `masteryBefore`,
    `masteryAfter`, `completedAt` are superAdmin-only on create
    and update; `student`, `questionIds`, `status`, `startedAt`
    are superAdmin-only on update. All session writes go through
    routes with `overrideAccess` (verified by grep), and read
    access is unchanged. `tests/practice-session-gates.test.ts`
    (14 tests).
  - G3 assignments class scoping: create is now async and checks
    the class belongs to the org and, for teachers, that they
    teach it; update for teachers is a Where confined to taught
    classes (orgAdmins stay org-wide). `tests/assignment-class-scope.test.ts`
    (5 tests) plus updated pins in the coverage test file.
  - G4 users: `status` field update is superAdmin/orgAdmin-only
    (the suspend route uses overrideAccess; a suspended student
    can no longer PATCH themselves active), and a `beforeChange`
    hook rejects assigning or removing the `superAdmin` role by
    any non-superAdmin actor, while system writes with no
    `req.user` pass through. `tests/user-role-gates.test.ts`
    (8 tests).
  - S3: `Organizations` admin-panel rule aligned from
    `Boolean(req.user)` to superAdmin-only, matching Users.
  - S9: digest bearer comparison uses timing-safe comparison
    (`src/lib/secret-compare.ts`, SHA-256 + `timingSafeEqual`;
    `tests/secret-compare.test.ts`, 3 tests). The digest e2e
    (401 without secret, 200 with) still passes.
  - S1 ownership reassignment is partly covered by the G2
    gates (`student` field on sessions); remaining
    ownership-field writes were reviewed and left as logged
    remainders only where no REST write path exists.
- Item 1, proxy expired-token case: ATTEMPTED AND REVERTED — DO
  NOT SHIP AS-IS. A hand-rolled HS256 verifier using Web Crypto
  only (`src/lib/token-verify.ts`, no new dependency) passed 7
  unit tests (valid, expired, tampered, wrong secret,
  malformed/wrong-alg, unknown without secret/no-exp). The live
  probe (`e2e/sprint4-proxy.spec.ts`, real Payload token must
  pass, tampered token must redirect) FAILED: a real token that
  Payload itself accepts via `/api/users/me` (200, correct user)
  was rejected by external verification. Diagnosis (booleans
  only, the secret value was never read, printed or stored):
  the token is a well-formed HS256 JWT with a future `exp`;
  Payload's own `me` accepts it; independent HMAC (node:crypto)
  and jose verification with the secret as Next's own env loader
  reads it from `.env` both fail; the cause could not be
  determined without handling the secret value, which is out of
  scope. Shipping it would bounce every signed-in user to
  `/login`, so `src/proxy.ts` was restored to the previous
  presence-only check (cookie present passes through; layouts
  remain the enforcement points), and the verifier, its tests
  and the probe spec were REMOVED, not left as dead code. The
  revert is documented in a comment in `src/proxy.ts`. Do not
  re-add verification without a live probe proving a real
  Payload token passes.

Tested and how:
- `tsc --noEmit` clean (final run, after all changes including
  the proxy revert and the phase6 selector fix below).
- Vitest: 321/321 across 34 files (final full run). New/changed
  coverage this sprint: digest-run 4, library-guard 6,
  login-lock 4, monitoring-inert 4, parts-guard 4,
  practice-session-gates 14, assignment-class-scope 5,
  user-role-gates 8, audit-context 8, secret-compare 3, plus
  rewritten canReadAssignment/field-rule pins in the two
  access-rules files. One pre-existing coverage pin had to be
  updated deliberately (assignments create/update now enforce
  the class scope; the old test pinned the org-only behaviour).
- `npm run build` clean (production build, twice: once before
  and once after the final Organizations type fix).
- Playwright e2e: the full suite could NOT be made to pass in
  one run in this sandbox, and that is reported honestly rather
  than smoothed over. Four full runs were attempted against a
  fresh local database (migrate + seed + bootstrap): run 1
  (Turbopack dev) 6 passed / 5 failed / 18 did not run; run 2
  (webpack dev) 7 passed / 6 failed / 16 did not run, with the
  dev server OOM-killed (SIGKILL) mid-run; run 3 (production
  `next start`) 11 passed / 3 failed / 15 did not run — two of
  the three were the dev-accept-link tests, which return no link
  in production by design; run 4 (webpack dev, `--workers=1`)
  12 passed / 3 failed / 14 did not run. Causes observed:
  Turbopack dev-server panic (SIGABRT, stale task reference),
  OOM SIGKILL of the dev server under suite load (6 GB sandbox),
  dev-server hydration races (clicks landing before hydration,
  elements detaching), serial-describe aborts after the first
  failure in a file, and the known slow heatmap. The failures
  ROTATE between runs (the same test passes in one run and
  fails in the next), which is the signature of environment
  instability, not a deterministic regression; the API-level
  accept-flow probe (invite → accept → ok:true) passes, and no
  failure message implicates the Sprint 4 access changes. Every
  spec file passed at least once across the runs. Final
  targeted re-run on the warm webpack server: 5/5 —
  phase5-importer, phase6-landing, and all three Sprint 3
  proofs (digest, library guard, lock). One pre-existing test
  bug was fixed to get there: `phase6-landing.spec.ts` used
  `getByText(/Welcome back, Sara/)`, which also matches Next's
  `__next-route-announcer__` and fails strict mode; it now
  asserts the heading role (same assertion, announcer-proof).
- External services actually exercised: local PostgreSQL 16
  only (migrate, seed, dev/prod servers, e2e, Lighthouse).
  Neon, Cloudinary, Brevo, Sentry and the AI provider were NOT
  exercised: no credentials exist in this environment, Brevo
  stayed unconfigured (digest emails were console-logged /
  skipped), and no event was sent to Sentry. All of those have
  code waiting for credentials only.

NOT done, untested, or logged remainders:
- Proxy JWT verification (item 1): reverted, see above. Layouts
  remain the enforcement points; expired tokens are handled by
  Payload's own validation on the next layout check.
- G5 structural remainder: questions staff read is unscoped
  (all rows incl. inactive/ungranted subjects) because
  questions carry no org/class field — collection scoping is
  impossible as modelled; needs a product decision + schema
  change. The questions API route still returns `hints`
  verbatim to students; no client callers were found outside
  the route itself.
- G6 structural remainder: media read is any signed-in user and
  orgAdmin media writes are a bare role check; media has no
  `organization` field, so scoping needs a schema change.
- S5: scope-resolution caps (1000 users / 100 classes / 100
  grants / 500 topics) are availability notes only; untested
  beyond the caps.
- S6 curriculum readable by all signed-in users, S7 the
  `/app/practice/[id]` grant check being weaker than the marking
  route (mitigated by the `/app` layout grant block), S8 the
  legacy practice route ignoring multi-part questions, and S10
  lectures having no publication gate: reviewed, by design or
  out of scope, unchanged.
- `canSeeStudent` and `canAccessAuditLog` remain defined in
  `src/lib/access-rules.ts` with no production call sites; they
  mirror enforced collection rules and were left as tested
  specifications rather than removed (out of this sprint's
  item-2 list).
- Screen-reader pass, Sentry exercised, and Lighthouse mobile:
  not done, see the Sprint 3 section.
- E2E: no single all-green full-suite run exists from this
  session (see the run history above). The suite is green
  file-by-file across runs; a clean full run needs a machine
  with more memory than this sandbox or a production-mode run
  with dev-mode test adjustments (the dev accept link).
- SPRINT_PLAN.md was not updated by this coordinator run;
  Sprint 1 items 4–5 (Cloudinary/Brevo credentials, demo
  passwords) remain open for the user and out of scope.

## Push 2026-12-09 — Sprints 3+4, AI Tutor, OCR polish, grouped navigation, docs

- Pushed 2026-12-09 (user-approved) as snapshot commit
  601bb2491329e195345057a2485de0235806bcf6 on pakzin/eliteexamprep
  main: 323 UTF-8 files. Excluded as before: 6 binary images
  (their GitHub copies remain) and deleted src/components/SignOutButton.tsx
  (its GitHub copy remains). Remote head matched the prior sync record
  (89552b29) before pushing; remote vercel.json blob SHA matched local.
- Vercel deployment dpl_bf63Yr3QYfcTkSAdrR9PUH4y9hqM from that commit
  reached READY. Live checks: /api/health 200, homepage 200,
  /admin/ocr 200, /app/tutor 307 (unauthenticated redirect, expected).
  Live tutor chat still unproven (no AI key). This log entry itself is
  local-only until the next push.

## UI redesign — neutral classic palette, subject cards, helpful Today (2026-12-09)

Brief: classic black/white neutral colors with disciplined accents;
subject cards in Learn instead of the Subject dropdown; a more
helpful, card-based Today page; playful but calm tone. No schema
change, no migration, no new collection/env var, no change to OCR,
tutor chat, auth or access rules. Accent discipline per the
refinement: green/red/amber only where their meaning is required,
indigo only for focus rings, the active nav state and one primary
action; buttons/links/active tabs neutral black/white. Small
self-contained local SVG illustrations only (no external images,
no new dependencies).

### What was built

- **Neutral palette** (`src/app/globals.css`, the single token
  source): achromatic oklch tokens in both `:root` and `.dark` —
  dark page `#0A0A0A`-equivalent, neutral gray surfaces/borders,
  near-white text, mid-gray secondary text, no blue tint. Primary
  buttons/links are neutral black/white; `--brand`/`--ring` carry
  the existing indigo for focus rings and one primary action. The
  dark UI the user uses is kept, neutralized; no toggle added, no
  light-theme flip. Hard-coded slate/indigo spots in student and
  portal surfaces were converted to tokens (`study/[id]`,
  profile, portal content filter, indigo links in library /
  practice / session summary). Landing marketing pages were left
  alone (brand surface, out of scope). Semantic colors untouched
  where meaning requires them (mastery badges, Completed, Due
  soon, heatmap bands).
- **Subject cards** (`/app/study`): the Subject dropdown is gone.
  One card per granted subject — name, exam label
  (qualification · board, from `loadStudyResources`, which now
  returns subject qualification/board names; no schema change),
  counts by kind, progress bar and "X of Y done" / "Not started
  yet", plus a small deterministic SVG motif. Clicking a card
  opens that subject's items with an "All subjects" back link;
  the Type filter is now small chips in the per-subject view.
  Copy tightened to one intro line. Grouping/progress logic is
  pure in `src/lib/subject-cards.ts`. The proposed Exam → Subject
  → Chapter → Lesson hierarchy was NOT built (not approved).
- **Today rebuild** (`/app`): hero with greeting, one honest hero
  line from real counts and a single indigo primary action
  (first guidance item); "Up next" reuses `buildTutorGuidance`
  (resume → overdue → reviews → weakest topic → mistakes →
  upcoming); stat cards for reviews due / overdue assignments /
  day streak (streak from real activity only, as before);
  "Assigned to you" with per-assignment status and an amber
  "Due soon" flag; "How you're doing" mastery-by-subject cards
  with average, progress bar, weakest topic and a practise link;
  recent sessions capped at 3. Two real bugs found and fixed
  while rebuilding: subject names rendered as "Subject" (topic
  rows only carry a subject id at depth 1 — subjects are now
  fetched for names), and subject labels could be faked Secure
  by totals across topics (label now needs one topic with 3+
  attempts). New grouping/counting logic is pure in
  `src/lib/today-summary.ts`. No numbers are invented anywhere;
  empty states are honest and friendly.
- **Illustrations** (`src/components/SpotArt.tsx`): Today hero
  art, per-subject motifs (4, deterministic by subject id), and
  an empty-state book spot — inline SVG, neutral + one indigo
  shape, aria-hidden. `EmptyState` gained an optional `art` prop.
- **Docs**: README design-token paragraph and student-app
  description updated to the neutral palette, subject cards and
  rebuilt Today. `.ui-redesign/` added to `.gitignore`.

### What was tested and how (all actually run)

- `npm run typecheck` (`tsc --noEmit`): clean.
- `npm test` (Vitest): **349/349 across 37 files**, including 2
  new test files — `tests/subject-cards.test.ts` (grouping,
  counts, progress, motif, exam labels) and
  `tests/today-summary.test.ts` (mastery aggregation, label gate,
  due-date split, due-soon, hero line).
- `npm run build` (production): clean.
- Playwright smoke (`e2e/ui-redesign.spec.ts`, 3/3 pass) against
  a fresh local PostgreSQL 16 (migrations + seed run locally;
  the project `.env` Neon URI was never used), dev server on
  http://localhost:3000, as seeded Sara: Today renders hero,
  Up next, stats and mastery cards (desktop); Study library
  shows subject cards, per-subject view with kind chips, and the
  Quizzes chip filters to the seeded quiz (desktop); 390px
  viewports render with no horizontal overflow. A temporary
  dark-mode spec (deleted after the run) verified the `.dark`
  background is achromatic near-black. Screenshots in
  `.ui-redesign/`: today-desktop.png, today-mobile.png,
  study-desktop.png, study-mobile.png, plus today-dark.png and
  study-dark.png. All six were visually inspected: neutral
  surfaces, white primary buttons in dark mode, indigo only on
  the hero CTA and illustration accents, amber/green only where
  meaningful.
- Verification environment notes: local Postgres was started
  as the `postgres` user (root cannot run it) on a /tmp socket;
  the dev server ran with local-only env overrides from
  /tmp/eep-local.env and the project `.env` file was not
  modified. Dev server and Postgres were stopped afterwards.

### NOT done or untested

- The full existing Playwright suite was NOT re-run (only the
  new `ui-redesign` spec); no regressions were observed in
  typecheck/tests/build, but other journeys were not re-proven
  in this run.
- Live-site appearance was NOT checked (no push, no Vercel
  changes, per the brief); the redesign is local-only until
  pushed and deployed.
- No screen-reader pass, no Lighthouse run in this round.
- Portal/admin surfaces were re-tokened but not click-tested
  beyond the build; their layouts are unchanged.
- The stale "Subject" fallback and label-gate fixes above were
  covered by the new unit tests and the re-run smoke spec, not
  by a separate regression test file.

## Push 2026-12-09 — UI redesign (neutral palette, subject cards, Today)

- Pushed 2026-12-09 (user-approved) as snapshot commit
  da9fe774144ad80326aa5a8e5f9d01f7605fb086 on pakzin/eliteexamprep
  main: 329 UTF-8 files. Excluded as before: 6 binary images
  (their GitHub copies remain) and deleted src/components/SignOutButton.tsx
  (its GitHub copy remains). .ui-redesign/ screenshots are gitignored
  and were not pushed. Remote head matched the prior sync record
  (601bb249) before pushing; remote vercel.json blob SHA matched local.
- Vercel deployment dpl_Ch6TakX78HyTiCSpxEBGcs4JU4hb from that commit
  reached READY. Live checks: /api/health 200, homepage 200,
  /app/study and /app 307 (unauthenticated redirects, expected).
  The IB subject-card label duplication ("International Baccalaureate ·
  International Baccalaureate") was left as-is at the user's push
  approval. This log entry itself is local-only until the next push.

## Partner past papers integration (2026-12-10) — BUILT and TESTED

Date: 2026-12-10. Brief: integrate the partner's Past Papers work
into the live app, maths-first, without rewriting anything or
changing the stack. Environment: fresh local PostgreSQL 16 on
http://localhost:3000 (never 127.0.0.1; Origin header for
cookie-auth API calls; Chromium headless shell only). The
project `.env` (Neon URI) was never used and never edited; all
commands used local env overrides from /tmp. The partner zip was
read read-only from /tmp/partner-check/elite-exam-prep (never
written to, never committed); the partner seed script was never
run against any database. No GitHub push, no Vercel changes, no
credentials/sign-ins beyond the local seeded demo accounts, no
migrate/seed against Neon, no Cloudinary/Brevo/Sentry/AI-key work.

### Phase 0 — Baseline (before changing anything: unit/build only)

Run first, before any code change: `npm run typecheck` clean;
`npm test` 350/350 Vitest across 37 files; `npm run build` clean.
This re-confirms the parent's verified baseline on this tree
exactly. The representative Playwright subset could NOT be run
before the code changes (no local database existed yet in this
workspace — PostgreSQL had to be installed and the cluster
created first), so the e2e baseline was established on the fresh
database after implementation instead, and is reported honestly
below: the first journeys run failed one pre-existing test (see
"Bug found" below) and skipped the rest of its serial describe.
Pre-change e2e state in this run therefore rests on the earlier
runs recorded in this log, not on a fresh pre-change run.

### Fit analysis (verified against the partner copy + live code)

Partner facts confirmed by reading the extracted copy (not
assumed): 17 subject files, 2,291 papers (2,227 in data/text/*.json
+ 64 for 4024.json beside it); JSON values are stringly typed
(year/paper/variant/chars as strings — the importer coerces);
JSON `level` says "O Level" for all four 97xx files; longest
extracted text 118,612 chars (9701); 2059/3247 store paper 0 for
QPs; 4 QPs are unpaired in the data (the seed script's note).
Full-directory dry run below reconciles: 336 mapped + 1,955
skipped = 2,291.

What fits / what does not, and why:

- FITS, new collection (decision: new `pastPapers`, NOT an
  extension of `papers`). The live app already has `papers` (one
  row per exam sitting; `questions.paper` links to it and a hook
  denormalises board/year from it) and authored `learningContents`
  kind='paper' (interactive practice papers with questions). The
  partner model is a third concept — one row per source PDF.
  Changing `papers` semantics would have broken the question
  link; a new collection keeps all three distinct, including in
  UI copy ("Past paper PDFs" vs the practice papers above).
- FITS, grant scoping: the `grantScopedRead` pattern from
  src/collections/StudyContent.ts (subject in the student's
  org's live grants + isActive + published for students) is
  reused verbatim in shape for pastPapers, with the Lectures
  variant for staff (drafts visible to orgAdmins/teachers for
  review). Pure rules in src/lib/access-rules.ts
  (`canReadPastPaper` / `canStudentReadPastPaper`) + tests.
- DOES NOT FIT, subject identity: live Subjects have slug/name/
  qualification/board and no syllabus-code field; partner data
  keys by code. The importer resolves code -> live subject ONLY
  through the explicit committed mapping
  `PAST_PAPER_SUBJECT_SLUGS` in src/lib/past-papers.ts (9709 ->
  a-level-mathematics; 4024 and 4037 -> null, because those
  maths syllabuses have no row in the live curriculum and
  mapping them onto IGCSE/IB Mathematics would mislabel them;
  every other code is unknown). Unresolvable papers SKIP with
  a logged reason. Subjects, qualifications and grants are
  never auto-created from partner data. Consequence: only 9709
  imports today; 4024 (64) + 4037 (64) skip until the
  curriculum adds those subjects.
- DOES NOT FIT, partner access: the partner app is public-read
  with any-signed-in-user writes and a 5-collection SQLite
  schema. None of that was carried over: writes are
  superAdmin-only and reads are grant-scoped, and
  `extractedText` is superAdmin-only at field level.
- KEPT: the IB label fix in src/lib/subject-cards.ts
  (`examLabelForSubject` collapsing consecutive duplicate
  qualification/board names) — that file was not touched.
- The 2059/3247 filename fix is kept in `parsePaperVariant`
  with a comment, although both codes are non-maths and are
  never imported.

### What was built

1. **Collection** `pastPapers` (src/collections/PastPapers.ts,
   registered in payload.config.ts): subject, year, session
   (may-june/oct-nov/feb-march), type (qp/ms), paperNumber,
   variant, filename (unique), slug (unique), paperKey (unique
   dedupe key), sourceUrl (link only, never re-host), pairedPaper
   self-relationship, pages, charCount, lowText, extractedText
   (textarea, maxLength 200000), status draft/published
   (default draft), isActive. One NEW migration
   `20261210_054440` created with `npm run migrate:create`
   (Payload-generated; no existing migration edited) and
   applied locally. Generated Payload types regenerated
   (`npm run generate:types`).
2. **Import path, no data files in the repo.** Pure mapping in
   src/lib/past-papers.ts (level-from-code, 2059/3247 fix,
   paperKey/pairKey, slug/title, row validation with skip
   reasons) + src/lib/past-paper-import.ts (subject-file
   parsing, directory reading incl. the partner `text/`
   layout, dedupe within a run, upsert-by-paperKey + QP/MS
   pairing). CLI: scripts/import-past-papers.ts
   (`npm run import:past-papers`, --dir/--file/--codes/
   --dry-run) reading from `PAST_PAPERS_JSON_DIR` (documented
   in .env.example with no value). Route: superAdmin-only
   POST /api/app/past-papers/import (Zod body, preview then
   confirm, same mapper). Both import as draft and pair
   afterwards. Only a small hand-written fixture is committed:
   tests/fixtures/past-papers-9709.json (3 rows, synthetic
   text, example.invalid URLs, deliberately carrying the
   partner's wrong "O Level" level to prove it is ignored).
3. **Student browse** in /app/study (per-subject view):
   `loadPastPapers` (src/lib/study.ts, grant-scoped,
   published/active only, extractedText stripped) +
   grouping/counting in src/lib/past-papers.ts
   (`groupPastPapers`: year desc, May/June → Oct/Nov →
   Feb/March, qp before ms). Section "Past paper PDFs"
   grouped by year/session, QP/MS pairing visible as a link
   to the paired paper, each paper opening its sourceUrl in
   a new tab. No chapter/lesson hierarchy was built. Subject
   card counts are unchanged (they count authored content).
4. **OCR bridge, minimal only.** /admin/ocr?pastPaper=<id>
   prefills the OCR review screen from the row's extracted
   text via the Payload REST API (field-level access returns
   the text to superAdmins only), sets the slug prefix/title/
   year from the row, and parses rows immediately — no
   re-OCR, no new route, no server round-trip beyond the
   existing REST fetch. The collection description documents
   the URL pattern.
5. **Seed demo data** (scripts/seed.ts): 4 real 9709 rows
   (filenames, source URLs, page/char counts verified
   against the partner file), two published QP/MS pairs
   (May/June 2026 Paper 1 Variant 1; May/June 2025 Paper 1
   Variant 2), A-Level Mathematics only, no extracted text
   seeded. No non-maths subjects in seed or grants.
6. **Docs:** README.md (new Past-paper PDFs section +
   structure/script lines), .env.example
   (PAST_PAPERS_JSON_DIR). No new dependencies, no new UI
   framework, neutral palette, existing components reused
   (PageHeader/Card/Badge).

### What was tested and how (all actually run, exact counts)

- `npm run typecheck`: clean (one error found and fixed
  during the run: the script used `readFileSync` from
  node:fs/promises; generated types had to be regenerated
  for the new collection first).
- `npm test`: **365/365 Vitest across 38 files** (350
  baseline + 15 new in tests/past-papers.test.ts: level
  derivation, subject resolution incl. 4024/4037 skip,
  2059/3247 fix, row mapping incl. string coercion and
  skip reasons, fixture end-to-end mapping + dedupe,
  grouping order/labels, grant-scoping/access rules incl.
  extractedText hidden from students/staff).
- `npm run build`: clean (production build, after all
  source changes).
- **Importer against the REAL partner data (read-only
  source, local test DB only):** --codes 9709 --dry-run:
  336 mapped, 0 skipped. Full directory --dry-run: 336
  mapped, 1,955 skipped (2,291 total; skips are non-maths
  codes and 4024/4037 with no live subject). Real import:
  332 created + 4 updated (the seeded rows, matched by
  paperKey), 168 QP/MS pairs linked; re-run: 0 created,
  336 updated, 168 pairs (idempotent). DB check after
  import: 336 draft rows, all 336 paired, all 336 with
  extracted text, max charCount 94,065. NOTE: importing
  re-asserts draft status, so the 4 seeded published rows
  became drafts in that test database — the fresh database
  used for e2e was re-created afterwards (see below), and
  this is the documented importer behaviour (draft for
  review), not a bug.
- **Playwright** (fresh DB: migrations + seed; dev server
  http://localhost:3000): new e2e/past-papers.spec.ts
  **3/3 pass** — (a) superAdmin import route: preview
  writes nothing (wouldImport 3, skipped 0), confirm
  creates drafts and pairs QP/MS; (b) student browse:
  published granted-subject papers grouped by year/session
  with paired links and new-tab source links, drafts
  hidden, an ungranted-subject published row absent from
  both the student REST list and the study library, and no
  `extractedText` key in any student REST document; (c)
  OCR bridge: superAdmin REST sees extractedText, and
  /admin/ocr?pastPaper=<id> prefills the source text with
  the "no re-OCR needed" note. The spec deletes its
  fixture rows + test subject in afterAll; seats checked
  afterwards (3 active Demo Institute students, the one
  e2e student suspended).
- **Regression subset, same fresh DB:** e2e/journeys.spec.ts
  + e2e/tutor.spec.ts + e2e/ui-redesign.spec.ts **17/17
  pass** (13 journeys + 1 tutor + 3 redesign) after the
  one fix below. The first journeys run in this cycle was
  5 passed / 1 failed / 7 did not run (serial describe
  skips the rest after a failure); the failure is recorded
  below and was not caused by this work.
- **Bug found (pre-existing, test-only fix):** the journeys
  heatmap-assignment test failed with a Playwright strict
  mode violation — the assignment title appears twice on
  the rebuilt Today page ("Up next" and "Assigned to
  you"). The assignment WAS created and visible; only the
  locator was ambiguous. Fixed in e2e/journeys.spec.ts
  (`.first()` + comment). No app code was changed for it.
  The leftover assignment row from the failed run was
  deleted from the test DB before re-running.
- **Bug found (own test bug, fixed):** the first
  past-papers run asserted the first source link was a
  fixture URL; groups sort newest-first, so the first link
  is a seeded 2026 row. Fixed to count fixture vs seeded
  links separately (3 + 4). No app code changed.
- `npm run verify:services` was NOT re-run in this cycle
  (no service configuration changed; Database PASS /
  Cloudinary + Brevo SKIPPED stands from the prior run).
- External services exercised: local PostgreSQL 16 only.
  Neon, Cloudinary, Brevo, Sentry and the AI provider are
  code-only / unconfigured in this run, as before.

### NOT done or untested

- The full Playwright suite was NOT re-run (phase5, sprint2,
  sprint3, phase6-landing specs); only journeys, tutor,
  ui-redesign and the new past-papers spec ran in this cycle.
- 4024/4037 cannot be imported until the live curriculum
  gains those subjects (mapping returns null by design).
  Importing the other 14 non-maths subjects is intentionally
  unsupported.
- The OCR bridge was verified with short fixture text only,
  not with a full ~90k-char extracted text in a browser, and
  no question extraction from a real paper was run end to
  end. The bridge is prefill-only by design (see above).
- The import route was exercised with the 3-row fixture
  only, not with a full-size (~MB) subject file; the 25MB
  body cap is untested at the limit.
- No live-site check (no push, no Vercel changes). The
  migration must run against Neon (`npm run migrate`) and
  the seed re-run from the operator's machine before the
  feature appears live; the importer must never be pointed
  at Neon casually (it writes rows).
- Audit-log insert failures appear in the dev-server log
  during the org-wizard journey (pre-existing noise,
  unrelated to past papers; tests still pass).
- Screen-reader pass, Sentry, Lighthouse mobile, and the
  60-student heatmap check remain as previously recorded —
  untouched by this work.

## Past-paper preparation sprint — Phase 1 foundation (2026-12-10) — BUILT and TESTED, stopped at a clean boundary

Date: 2026-12-10. Brief: provenance schema for questions extracted
from past papers, an extraction spike on real 9709 data, an
importance prototype, and a student preparation surface — with
the definition of "very important" and the lecture-linkage
approach left open. No push, no Vercel changes, no Neon, no
credentials. Worked against local PostgreSQL 16 only, with the
project `.env` untouched (it points at Neon): all local commands
used a `DATABASE_URI` override to a local database. The partner
zip was re-extracted read-only to `/tmp/partner-spike` (never
written into, never committed); the spike report lives at
`/tmp/past-paper-spike-report.json`, outside the repo.

### 1. Provenance schema — ONE new migration

Migration `20261210_072356` (created with
`npm run migrate:create`; no existing migration edited) adds
exactly five columns to `questions`: `past_paper_id` (FK to
`pastPapers`, SET NULL on delete, indexed), `importance_score`
(numeric), `isImportant` (boolean, default false),
`times_seen` / `years_seen` (numeric, default 0). Applied to
the local working database and to a fresh scratch database (see
verification below).

- `pastPaper` is staff-only at field level (superAdmin/orgAdmin/
  teacher, same pattern as `correctAnswer`); students never
  receive the link. It is distinct from `paper` (the exam
  sitting). Unit-tested statement of the rule:
  `canReadQuestionPastPaperLink` in `src/lib/access-rules.ts`
  (`tests/question-provenance-access.test.ts`).
- The computed signal vs the human flag stay distinguishable in
  the collection admin descriptions, in code
  (`src/lib/question-importance.ts`), and in student copy:
  `importanceScore`/`timesSeen`/`yearsSeen` are read-only
  "AUTOMATIC SIGNAL" fields; `isImportant` is the "HUMAN FLAG".
  Students see "Most important" only for the flag, "Frequently
  asked" for the signal alone.
- The import route accepts a batch `pastPaperId` (validated:
  must be an existing `pastPapers` row, 400 otherwise; ignored
  on preview) and the OCR save flow sends it when the review
  was opened from `/admin/ocr?pastPaper=<id>`, so saved
  questions link to their source paper. Saving still requires
  a topic + correct answer per row and publishes nothing.

### 2. Extraction spike on REAL data (9709, 2022–2026, read-only)

Script `scripts/spike-extract-9709.ts`
(`npm run spike:extract-9709`, `PAST_PAPERS_JSON_DIR` outside
the repo, no database access, report to `/tmp`). It runs the
existing parser over real QP `extractedText`, adapted only via
the new `src/lib/past-paper-extraction.ts` (furniture stripping
+ end-of-paper cut, then the unchanged parser), plus two
guarded parser fixes found by the spike itself (see below).
Final run, 168 QP papers (all 9709 QPs, 2022–2026):

- Candidates parsed: **1,260** (7.5 per paper; per-paper
  averages 5.8–9.9 by paper number). Total marks 9,697.
- Marks captured: **1,243/1,260 (98.7%)**. With parts:
  918/1,260 (72.9%). With a stem-level command word: only
  64/1,260 (5.1%) — command words mostly live in part texts,
  not stems, so stem-level capture is poor; noted, not fixed.
- Low-confidence (<50%) candidates: **0**. That does NOT mean
  the stems are clean: confidence only measures marks presence,
  stem length and weird characters after furniture stripping.
  Notation flattening is pervasive (superscripts flattened to
  plain digits, `cos θ` rendered `cosi`, inequalities as
  `0 1 i 1`), and diagram-only questions have no text-layer
  number or stem at all.
- Manual check, Oct/Nov 2025 Paper 1 (9709_w25_qp_11, 11 real
  questions): **9 drafts**. Q1–Q5 and Q9–Q11 correct with
  plausible marks (4/5/5/6/7/8/7/11); Q7/Q8 (sector + area
  diagram questions) merged into the Q6 draft (22 marks)
  because their numbers/stems live only in the diagram. A
  human must split such drafts in review; the parser must
  never invent the boundary.
- Failures with examples (from the report, first 12 kept):
  `9709_s26_qp_15` Q2 "A tank is being filled with water…"
  (no marks found); `9709_s26_qp_45` Q1 stem is cover text
  (question 1 not found in that 2026 paper's layout);
  short stems that are genuinely 1-mark questions, e.g.
  "Find 6sin2xdx." (flag, not defect).
- Mark schemes: 168 MS rows checked, 7,393 question-key
  lines. The MS format is tabular method-mark prose
  ("Question / Answer / Marks / Guidance" with M1/A1/B1
  steps, e.g. `1 Use of b2 – 4ac *M1`), NOT `1. <answer>`
  lines, so the existing mark-scheme reader yields no usable
  correct answers. Candidates stay blocked until a human
  supplies topic + answer from the mark scheme. Extraction
  never invents answers and nothing auto-publishes.
- Parser fixes the spike forced (both unit-tested, existing
  parser tests still pass):
  - Bare question numbers (`1 Find …`, no dot) now split,
    guarded: higher-than-last number + capitalised stem/part
    label + current block already has a marks marker, so a
    bare number inside an unmarked question does not split,
    and a missing diagram-only number does not strand later
    questions. Bare-alone digit lines are sequential-only, so
    equation fragments (`2`, `8` from flattened superscripts)
    no longer open phantom questions.
  - MCQ `[n]` marks after the last option are now counted
    (they were dropped, so MCQ drafts reported "no marks").
  - Extraction layer drops `(cid:…)` artefacts, barcode
    lines, dotted answer space, upside-down margin words
    (`NIGRAM/SIHT/…`), ©/turn-over lines, and cuts
    Additional/Blank-page end matter.

### 3. Importance prototype (pure lib, tested)

`src/lib/question-importance.ts`: stem-family normalization
(numbers → `#`, single-letter variables → `v`, letter/digit
runs split so `3kx2` groups with `2kx5`), frequency analysis
(one count per paper; score = distinct years; threshold
parameterized, default 3+ distinct years), and display
resolution (human flag → "Most important", signal-only →
"Frequently asked", else nothing). Tested on fixtures and on
real 9709 stem shapes (quadratic-roots family across 3 years
groups correctly).

**Finding (honest, and it changes the open question):**
stem families almost never repeat across years — 1,172
distinct families from 1,254 occurrences: 1,169 seen in 1
year, 3 in 2 years, **0 in 3+ years**. At the default
threshold the automatic signal surfaces nothing. CAIE writes
fresh wordings each sitting; repetition lives at topic/skill
level, not stem level. The prototype code is correct and
parameterized, but stem frequency alone does NOT define "very
important" for 9709 2022–2026. The human flag is the only
working importance mechanism today. No batch job applies
frequency results to questions yet (deliberate: nothing to
apply until the definition is settled).

### 4. Student preparation surface

- Session-builder weighting (`src/lib/session-builder.ts`):
  `BuilderQuestion.isImportant` sorts important questions
  first within their difficulty bucket, after the fresh-first
  rule and before topic priority; difficulty balance and the
  7-day rule are unchanged, and with no flags set the order
  is identical to before. The builder is agnostic to how the
  flag was set. The sessions route resolves it as human flag
  OR frequency signal (3+ years).
- Marker display: shared `ImportanceBadge` component
  (amber `warning` badge for "Most important", neutral
  outline badge for "Frequently asked", nothing otherwise),
  shown in the library, in single-question practice
  (`PracticeForm`), and in the session runner
  (`SessionRunner`, via the `importance` field on
  `publicSessionQuestion` — the `pastPaper` link is never in
  that whitelist). Neutral palette kept; semantic amber only
  for the confirmed flag.
- The subject-cards label fix (`src/lib/subject-cards.ts`)
  was left untouched, as required.

### Lecture-linkage design (NOT built — options + recommendation)

Correction to the brief's grounded facts, found by reading the
code: `learningContents` ALREADY has `topic` and `lecture`
relationships, resolved from the document's labels by the
collection hook — lecture-kind content is placed under a
`lectures` outline row and a topic. What does not exist is any
link from a *question* to a lecture, nor from a `lectures`
outline row to a topic (outlines carry subject + sequence
only). Options:

- **A. Topic link on `lectures` outlines** (`lectures.topic`):
  one migration; a super admin assigns each lecture outline
  to its chapter. Questions then reach a lecture indirectly
  (same topic). Cost: manual assignment for every outline;
  imprecise when a topic has several lectures.
- **B. Lecture reference on questions** (`questions.lecture`
  → `lectures`): one migration; per-question, set at OCR
  review time (the reviewer already picks a topic). Most
  precise; most review effort; one question → one lecture
  only.
- **C. Topic-only provenance, no lecture link**: no migration.
  A question's chapter is its existing `topic`; its lecture(s)
  are the lecture-kind `learningContents` rows sharing that
  topic. Imprecise (several lectures per topic) but honest
  and free.
- **Recommendation: C now, B later if needed.** "Which
  chapter/lecture is this question from" is answered today
  by topic + the lectures listed under it; building B
  before any question actually needs lecture-level targeting
  adds review burden for no student-facing gain. If the
  pilot shows students need "practise the questions from
  this lecture", build B and backfill from the OCR review
  screen. Do not build A: it duplicates C's imprecision
  with a migration's worth of manual assignment.

### Verification (all actually run, exact counts)

- `npm run typecheck`: clean.
- `npm test`: **394/394 Vitest pass across 41 files** (was
  365 across 38 in the previous cycle). New: 10
  question-importance tests, 9 past-paper-extraction tests
  (incl. end-matter cut + marks-guard + missing-number
  cases), 2 provenance-access tests, 3 session-builder
  weighting tests, 3 session-projection tests. Two real bugs
  found by the new tests and fixed in the run (MCQ trailing
  marks; bare-number over/under-splitting — see §2).
- `npm run build`: production build passes.
- Playwright, fresh scratch database `elite_pastpaper_e2e`
  (created empty, all migrations applied, seed re-run,
  super admin bootstrapped; dropped after the run):
  `e2e/past-paper-prep.spec.ts` **5/5** — provenance link
  staff-only / marker visible to students; library "Most
  important" + "Frequently asked" markers; session weighting
  (important question first in a dedicated 2-question topic);
  OCR bridge parses the past-paper text into 3 review rows
  and save stays blocked without topic/answer (nothing
  written, verified via the API); import route rejects an
  unknown `pastPaperId`, previews without writing, links a
  known one on confirm. The spec hard-deletes everything it
  creates in `afterAll` (questions, session, past-paper row,
  both topics) so later specs see a seeded database — this
  mattered: an earlier version left the topics behind and
  the journeys progress-table test failed (Sara pushed off
  page 1 by the extra per-topic rows); fixed by the cleanup
  and re-verified on a reset database.
- Regression on the same reset scratch database:
  `e2e/past-papers.spec.ts` **3/3** and `e2e/journeys.spec.ts`
  **13/13** (rerun with a Playwright-managed dev server, which
  supplies `CRON_SECRET`/`LOGIN_LOCK_MS` via
  `playwright.config.ts`). In an earlier combined run the
  digest journey failed only because the dev server had been
  started by hand without `CRON_SECRET` in its environment —
  an environment artefact, not a code regression; the rerun
  proves the route. Combined run before that: 15 passed, 1
  env-artefact failure, 5 skipped by serial abort.
- Spike re-run after the parser fixes: see §2 numbers
  (report at `/tmp/past-paper-spike-report.json`).
- No new environment variable: the threshold is a code
  constant (`DEFAULT_IMPORTANCE_MIN_YEARS`) and the spike
  reuses `PAST_PAPERS_JSON_DIR`, already in `.env.example`.
  README gained a "Question provenance and importance"
  section; `.env.example` needed no change.

### NOT done / untested + open questions

- NOT built: the lecture→topic migration (designed above,
  recommended against for now); a batch job/route applying
  frequency analysis to `questions` rows; mark-scheme answer
  extraction (tabular prose — see §2); 4024/4037 (no
  curriculum rows; importer still maps them to null).
- NOT exercised: a real PDF through the browser OCR path
  (e2e proves the extracted-text prefill + review + blocked
  save; the PDF/Tesseract path itself was not run with a
  real file in this sprint); the frequency analysis against
  a database (spike is file-only, by design); Neon, Vercel,
  Cloudinary, Brevo (untouched, as required).
- The seed process on the scratch database wrote all rows
  but did not exit on its own within ~4 minutes (data
  verified complete by row counts; the process was killed
  and e2e proceeded normally). Pre-existing behaviour, not
  investigated further here; worth noting if it recurs.
- OPEN QUESTIONS (not decided — everything built is
  parameterized/reviewable):
  (a) Final definition of "very important": frequency
  threshold vs hand-picked vs both. Evidence from this
  sprint: stem frequency yields nothing at 3+ years;
  candidates are topic/skill-level frequency, a lower
  threshold, or human curation alone.
  (b) Lecture linkage: options A/B/C above; recommendation
  C now, B later.
  (c) Extraction stays review-only: assumed yes; the spike
  strengthens the case (diagram loss + unparseable mark
  schemes). Nothing in this sprint auto-publishes.
  (d) Scope: 9709 2022–2026 only in the spike. 4024/4037
  need curriculum rows first (and their own spike run);
  the 14 non-maths subjects stay unsupported.
- No GitHub push, no Vercel changes. The new migration
  (`20261210_072356`) must run against Neon (via a Vercel
  build / `npm run migrate` from the operator's machine)
  before any of this appears live. Partner JSON was never
  committed (verified: no partner file under the repo; the
  only 9709 JSON in the tree is the 3-row test fixture).
