# Elite Exam Prep

Exam-preparation platform for **IB, IGCSE and A-Level Mathematics**, licensed to
institutes and independent teachers, who invite their students.

**Increment 1** — core platform plus both portals, structured so later modules
(AI mistake analysis, exam simulation, heatmap, revision planner, mock exam
builder, video, gamification, formula sheets, voice tutor, offline mode,
payments) can be added as new collections / routes / lib modules without
reworking the core. Those modules are intentionally **not** built here.

## Hierarchy & roles

```
Super admin (us)
  └─ Organization (institute OR independent teacher)
       ├─ Teachers (institutes only)
       ├─ Classes
       └─ Students (invite only)
```

| Role | Can do |
| --- | --- |
| `superAdmin` | Everything. Manages all content, organizations and exam-access grants, in the Payload admin panel at `/admin`. |
| `orgAdmin` | Owns one organization. Institute manager, or the independent teacher themselves (who is also the only teacher). |
| `teacher` | Belongs to an institute. Manages assigned classes, sees those students' progress. |
| `student` | Belongs to one organization, joins by invite only. Practises only exams their organization has access to. |

## Portals

- **Super admin — `/admin`** (Payload admin panel, plus a custom overview view at
  `/admin/overview`): create/edit/suspend organizations, choose the type and
  create its orgAdmin (Brevo invite), grant/revoke exam access per organization
  (qualification, board, subject, seats, start/end dates), manage curriculum,
  papers, questions and media with a live KaTeX preview field. "Delete" for
  content means setting `isActive` to `false` — history is kept.
  **The admin panel is totally separate from the other two surfaces**: it is
  not linked from the landing page, the portal, or the student app, and only
  `superAdmin` accounts may load it (enforced by `access.admin` on the users
  collection; other roles are redirected to the admin login). Super admins
  are kept out of `/portal` and `/app` the same way. A
  create-organization wizard at `/admin/create-organization` walks
  through details → first orgAdmin invite → exam access → review, and
  a read-only Preview as student view at `/admin/content-preview`
  shows unpublished content exactly as students will see it (answer
  keys hidden).
- **Institute / teacher — `/portal`**: branded with the organization's logo and
  name; shows exam access with seats used and expiry; institutes invite
  teachers and assign them to classes (the Teachers section is hidden for
  independent teachers); create classes and invite students one at a time or by
  CSV (`name,email,class`); suspend/reactivate students and resend invites;
  class progress with attempts, accuracy and topic mastery, filterable by
  class and topic, with CSV export; a read-only **Study content** list of the
  published lectures, notes, quizzes and papers the organization has access to.
  OrgAdmins manage invites at `/portal/invites` (pending/accepted/expired,
  resend, revoke) and see organization settings, the onboarding checklist and
  the seats panel at `/portal/settings`.
- **Student app — `/app`**: accept an invite (set a password) → Today
  dashboard (up-next list from the student's own data, reviews-due /
  overdue-assignment / streak stats, mastery by subject, recent
  sessions), resource library (filters in the URL, paginated,
  bookmarks), practice (KaTeX question, hints one at a time,
  server-side marking, worked solution after submission), **study
  library** (`/app/study`: one card per granted subject with counts
  and progress, then that subject's items with type chips; lectures,
  notes, quizzes and past papers; lectures/notes can be marked
  complete; quizzes are graded on the server with explanations after
  submission), bookmarks and a profile page (name, exam date).

## Landing page

The public landing page at `/` (hero, feature sections, How it works, FAQ,
footer, plus `/privacy` and `/terms`) uses screenshots captured from the
running app with seeded demo data — no mock images and no invented numbers.
It links only to Sign in and to the institute section; the super-admin panel
is deliberately not linked from it. Per-route titles come from `metadata`
exports (title template in the frontend layout), and the Open Graph image is
`public/og.png` (1200×630, built from the real Today screenshot) with the
favicon served as a valid ICO from `public/favicon.ico`.

## Study content (super-admin authored and published)

Lectures (video + transcript), notes, MCQ quizzes and structured past papers,
in the versioned JSON format `elite-exam-prep/learning-content` v1
(`src/lib/learning-content.ts`, adapted from the LMS frontend prototype;
Zod v3). The super admin authors and publishes everything — there is no
teacher authoring. Content moves draft → in review → published, and
only published items reach students:

- **Authoring** happens only in `/admin`: the `learningContents` collection
  (validated JSON document; the hook resolves subject/lecture/topic from the
  curriculum and rejects invalid documents), plus the **Import learning
  content** view at `/admin/import-learning-content` (paste or upload one JSON
  document, optionally publish immediately), and the `lectures` outlines.
  Attached source files reuse the `media` collection (Cloudinary when
  configured, local disk otherwise).
- **Publishing** snapshots the validated document (`publishedSnapshot`) and
  bumps `revision`; editing a published document re-snapshots it. Students
  only ever see published snapshots of content covered by a live grant of
  their organization. Drafts never leave the admin panel.
- **Students** (`/app/study`) see the projected document: quiz questions
  without `answerIndex`/`explanation` until the server grades their attempt
  (`POST /api/app/study/attempts`, idempotent replays via `clientAttemptId`,
  stale revisions rejected with 409). Lectures/notes are marked complete via
  `POST /api/app/study/complete` (one completion per student per item).
  Progress (quiz latest/best scores, completions) shows on the student
  dashboard and in portal class progress (including CSV export).
- The **AI study assistant** from the prototype is not implemented here: it
  belongs to the hosted backend behind the `/api/lms` contract (partners'
  scope) and appears disabled with a clear message. Paper OCR *is*
  implemented in this app — see [Paper OCR](#paper-ocr) below; that
  supersedes the earlier note that file extraction was partners' scope.

## Practice loop (students)

- **Practice sessions** (`/app/practice/new` → `/app/practice/session/[id]` →
  summary): pick a subject, topics, length (5/10/20) and mode (practice,
  timed, review). Questions are chosen by `src/lib/session-builder.ts` from
  subjects the student's organization has live exam access to, weighted
  towards lowest-mastery / too-little-data topics, avoiding questions
  answered correctly in the last 7 days, roughly 40% easy / 40% medium /
  20% hard. Sessions survive a refresh and can be resumed from the
  dashboard. Timed mode gives 1.2 minutes per mark (`TIMED_MINUTES_PER_MARK`
  in `src/lib/access-rules.ts`), disables hints, and is enforced on the
  server with 30 seconds' grace.
- **What to practise next** on the dashboard recommends one topic with a
  reason, and a Start button for a 10-question session.
- **Spaced review**: a wrong answer schedules a review after 1 day; correct
  reviews move it to 3, then 7, then 21 days (`src/lib/review-schedule.ts`).
  Due reviews start a review-mode session from the dashboard.
- **Mistake log** (`/app/mistakes`): every wrong answer, filterable by
  subject/topic, with the student's answer, correct answer, worked solution
  and Try again; an item is resolved after two correct answers.
- **Questions** carry `commandWord`, required `difficulty`, `skills`,
  `estimatedMinutes`, and optional multi-part `parts` (each part its own
  answer type, marks, hints and worked solution, marked per part).
  Super admins can bulk-import questions at `/admin/import` (CSV/JSON,
  preview with validation errors, upsert by slug) or via the template
  from `GET /api/app/questions/template`.

## Paper OCR

Super-admin-only, at **`/admin/ocr`** (linked from `/admin/import`).
Upload a past-paper PDF or a photo of a page; the text is read in the
browser — digital PDFs use their embedded text layer (pdfjs-dist),
scanned pages are rendered and read with Tesseract OCR
(tesseract.js, English) — or paste the paper text, or try the labelled
sample paper. The parser (`src/lib/ocr-parser.ts`, unit-tested) splits
the text into questions, reads `(a)/(b)` parts, `[n]` / `[Total: n]`
marks, command words and MCQ options, and can apply a pasted mark
scheme (`1. 3`, `2(a) 6x - 5`) as *suggested* answers.

Every extracted question is reviewed and edited before anything is
saved: stem, parts (each with its own answer type, marks and answer),
topic, answer type, correct answer, marks, difficulty, command word,
skills and estimated minutes, with a confidence score, its reasons,
and the raw extracted text beside it. Rows without a topic or a
correct answer are blocked from saving — OCR never invents answers.
From the review screen a super admin can **download or copy the
questions as JSON** (the same shape the importer and the seed files
use: slug, topicSlug, text, answerType, correctAnswer, marks,
difficulty, commandWord, skills, estimatedMinutes, hints,
workedSolution, options, parts, paperSlug), **save them straight
into the `questions` schema** through the same super-admin-only
import route `/admin/import` uses (upsert by slug), or **paste JSON
directly** in the same view for preview-then-confirm import. The
Questions collection itself remains editable at
`/admin/collections/questions`.

The OCR view also exports the reviewed paper as a `paper`-kind
learning-content JSON document (title, exam and subject labels, year,
questions with marks and subparts, no answer keys) for import at
`/admin/import-learning-content`, where it renders as an interactive
past paper in `/app/study`. A Content tools card on the admin
overview (`/admin/overview`) links to the OCR page, the question
importer, the learning-content importer, the student preview and the
organization wizard, so each tool is reachable from where super
admins land.

No new collection, migration, or environment variable: questions go
into the existing `questions` collection, and the OCR/PDF libraries
load their workers and language data from a CDN at runtime, so
extraction needs an internet connection in the browser. If extraction
cannot run, the paste-text path still works in full.

## Past-paper PDFs (source papers)

Separate from the authored practice papers above, the `pastPapers`
collection holds one row per source PDF — a question paper (QP) or
its mark scheme (MS) — from the partner's CAIE scrape (17 subject
files, 2,291 papers; only the maths codes are imported here, and
only 9709 Mathematics has a matching live subject today).
Students browse them at subject level in `/app/study`, grouped by
year/session, with QP/MS pairs linked; a paper opens its source
PDF in a new tab — the PDF is never re-hosted, and students never
receive the extracted text (superAdmin-only field). Imported rows
start as `draft` for super-admin review.

```bash
# Dry run against the real partner files (directory outside the repo):
PAST_PAPERS_JSON_DIR=/path/to/partner/data npm run import:past-papers -- --codes 9709 --dry-run
# Real import into the local database:
PAST_PAPERS_JSON_DIR=/path/to/partner/data npm run import:past-papers -- --codes 9709
```

The importer dedupes by `paperKey` (re-runs are safe), derives the
level from the syllabus code (97xx ⇒ A-Level — the JSON `level`
field wrongly says "O Level" for A-Level files), resolves subjects
only through the explicit maths mapping in
`src/lib/past-papers.ts` (never auto-creating subjects or grants),
and pairs QP↔MS afterwards. A superAdmin-only import route
(`POST /api/app/past-papers/import`, preview then confirm) takes a
single subject file for small imports. From a past-paper row, a
super admin can prefill the OCR review screen at
`/admin/ocr?pastPaper=<id>` with the row's extracted text instead
of re-OCRing a PDF. Partner JSON files are never committed (see
`PAST_PAPERS_JSON_DIR` in `.env.example`); unit tests use the small
hand-written fixture in `tests/fixtures/past-papers-9709.json`.
The `papers` collection (exam sittings, linked from questions)
and authored `paper` learning content are unchanged.

### Question provenance and importance (past-paper preparation)

Questions carry provenance and two deliberately separate importance
signals (migration `20261210_072356`):

- `pastPaper` — the source `pastPapers` row a question was
  extracted from, when known. Staff-only (students never receive
  the link); set automatically when a question is saved from
  `/admin/ocr?pastPaper=<id>` (the import route accepts a batch
  `pastPaperId`, validated against an existing row). Distinct
  from `paper` (the exam sitting).
- `importanceScore` / `timesSeen` / `yearsSeen` — the AUTOMATIC
  signal: distinct years (score) and total appearances of the
  question's stem family across past papers, from frequency
  analysis (`src/lib/question-importance.ts`, threshold
  parameterised, default 3+ distinct years). Read-only in the
  admin panel; a signal, never a verdict.
- `isImportant` — the HUMAN flag, set only by a super admin after
  review. Only flagged questions are labelled "Most important" to
  students; signal-only questions read "Frequently asked".

Students see the marker in the library, in single-question
practice, and in practice sessions (`publicSessionQuestion`
projection; the `pastPaper` link is never in a student
projection). Practice sessions weight important questions first
within their difficulty bucket (fresh-first still wins), whether
the flag came from the human flag or the frequency signal
(`src/lib/session-builder.ts` — agnostic to how it was set).

Extraction spike (read-only, no database, no publishing —
`npm run spike:extract-9709`, report written outside the repo):
the existing OCR parser, adapted for plain `extractedText`
(`src/lib/past-paper-extraction.ts`: page-furniture stripping,
end-of-paper cut, guarded bare-number question starts), over all
168 real 9709 question papers, 2022–2026: 1,260 candidates,
98.7% with marks captured, 72.9% with parts. Stems are lossy
(flattened superscripts/symbols; diagram-only questions have no
text-layer number and merge into the previous candidate), and
mark schemes are tabular method-mark prose, so no clean correct
answers come out of them — candidates always need a human to
supply topic + answer at `/admin/ocr`, and nothing auto-publishes.
Frequency finding: stem families almost never repeat across
years (1,169 families seen in 1 year, 3 in 2 years, 0 in 3+),
so stem-level frequency does not, on its own, define "very
important" — see the open questions in `ITERATION_LOG.md`. No
batch job applies frequency results to questions yet; scores
are set by hand in the admin panel (or by the analysis, once
the definition is settled).

## Teacher tools (`/portal`)

- **Assignments** (`/portal/assignments`): topic practice, quiz or study
  item, per class, with a due date. Students see "Assigned to you" on
  their dashboard; teachers see per-student status (not started / in
  progress / completed / late) and score.
- **Class progress heatmap** (`/portal/progress`): students as rows, topics
  as columns, cells coloured *and labelled* by mastery band (grey = no
  data). Click a cell for that student's attempts on that topic. Filters
  and CSV export are kept; the first column sticks and the table scrolls
  horizontally.
- **At-risk flags** on the portal dashboard and heatmap: inactive 7+ days,
  accuracy down 15+ points over the last 10 attempts vs the 10 before, or
  2+ overdue assignments (`src/lib/at-risk.ts`).
- **Weekly digest**: `GET/POST /api/cron/weekly-digest` (Vercel Cron,
  Monday 08:00 Asia/Karachi — see `vercel.json`; protected by the
  `CRON_SECRET` bearer token) emails each teacher/orgAdmin the class's
  activity, at-risk students and overdue assignments. Without Brevo it
  logs instead of sending, like other emails. A failing organization
  does not abort the run: its failure is recorded (`digestsFailed`)
  and the remaining organizations still get their digests.
- **Audit log** (`/portal/audit`, orgAdmin-only and org-scoped; super admins see all in
  `/admin`): grant/invite/user/class/organization/content-publish events written from
  Payload hooks, with before/after diffs. The `organization.deleted` entry
  carries no organization reference (the row is gone) but keeps the
  organization id as its target.

## Security & reliability

- **Rate limiting** (`src/lib/rate-limit.ts`, Postgres-backed `rateLimits`
  table): login 5/15 min per IP+email (enforced by Payload's own
  `maxLoginAttempts` lock on the users collection), forgot-password 3/hour
  per email, invite creation 100/hour per org, answer submit 60/min per
  user, CSV invite upload 5/hour per org. Exceeding a limit returns 429.
- **Seat enforcement** on the server at invite creation *and* acceptance,
  counting active students only; students whose org grant has expired (or
  not yet started) see a friendly "contact your teacher" page in `/app`.
- **Health**: `GET /api/health` pings the database and returns status,
  version and time. **Service check**: `npm run verify:services` checks
  Neon/Postgres, Cloudinary and Brevo and prints pass/fail per service —
  do not claim a service works until it passes.
- **Monitoring**: Sentry is a no-op unless `SENTRY_DSN` is set
  (`src/lib/monitoring.ts`).
- **AI hints (off by default)**: `src/lib/ai-gateway.ts` calls an
  OpenAI-compatible provider only when `AI_API_KEY` is set, validates the
  response with Zod, checks hints do not leak the final answer, and logs
  tokens/latency to `aiRequests` (20 requests per student per day). With
  no key the buttons are hidden and the UI says AI hints are not part of
  this preview. The provider was not exercised in this workspace (no key).

## AI Tutor (`/app/tutor`, student-facing only)

- **Guidance first, chat second.** The Tutor tab shows a "What to do
  next" list computed from the student's own data — in-progress
  session, overdue assignments, due spaced reviews, weakest topic,
  unresolved mistakes — with deep links into existing pages
  (`src/lib/tutor.ts`, pure and tested; no LLM needed). The list is
  scoped to the student's live grants: only their institute's exams.
- **Chat** (`POST /api/app/tutor/chat`) goes through the same server
  AI gateway as hints (`src/lib/ai-gateway.ts`, unchanged): 20
  messages per student per day, Zod-validated body, leak-checked.
  With no `AI_API_KEY` it returns 503 and the tab says plainly the
  tutor is not switched on yet — the guidance still works. The
  route never loads question data, so no answers or keys can leak
  into a prompt. Context rule: quiz context gets hints only, never
  answers; lecture/notes context may be explained fully.
- **No new variables**: `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`
  already exist in `.env.example`. The LLM chat was not exercised
  live (no key). No teacher view in this round, by design — see
  `TUTOR_REQUIREMENTS.md`.

## Design system and app shell

- **Components**: shadcn/ui primitives (Radix) copied into `src/components/ui`
  plus lucide-react icons, with app-level components in `src/components/app`
  (`PageHeader`, `StatCard`, `EmptyState`/`ErrorState`, `MasteryBadge`,
  `ScoreRing`, `TopicTile`, `DataTable` with search, sort, filter, pagination
  and CSV export). Forms use react-hook-form with `zodResolver`, reusing the
  schemas in `src/lib/validation.ts`. Toasts come from sonner (`<Toaster />`
  in the frontend layout).
- **Tokens** (`src/app/globals.css`): classic neutrals only — true
  black/white/gray (achromatic oklch, no blue tint); primary buttons
  and links are neutral black/white, and the single indigo accent
  (`--brand`/`--ring`) is reserved for focus rings, the active nav
  state and one primary action. Green/red/amber are semantic only
  (success / error / warning). 8px control radius, 12px card radius,
  Inter via `next/font`, type sizes 12/14/16/20/24/32 only,
  tabular numerals (`.tnum`) for scores, timers and tables. Dark mode uses
  the same tokens (`.dark` class) with a toggle in the user menu that
  respects the system preference. Small inline-SVG spot illustrations
  (`src/components/SpotArt.tsx`, no external images) decorate the
  Today hero, empty states and subject cards.
- **App shell** (`src/components/app/AppShell.tsx`, shared by `/app` and
  `/portal`): collapsible icon sidebar, sticky top bar with Cmd+K search
  (topics, students, classes, pages), a notifications bell and a user menu
  (profile, theme, sign out). Below 768px students get a bottom tab bar and
  the portal gets a menu Sheet. Content max width is about 1200px.
- **States**: `loading.tsx` skeletons and `error.tsx` pages in `/app` and
  `/portal`, plus friendly not-found and forbidden pages.
- **Dates**: only `src/lib/format-date.ts` — "5 Apr 2027" and
  "5 Apr 2027, 17:13" (Asia/Karachi default, per-user timezone if set).

## Tech stack

- **Next.js 16 (App Router) + TypeScript + Tailwind CSS 4**
- **Payload CMS 3** in the same app: schema, authentication, access control,
  super-admin panel. UUID ids (`idType: 'uuid'` on the Postgres adapter).
- **Neon (serverless PostgreSQL)** via `@payloadcms/db-postgres`, with Payload
  migrations (`src/migrations/`). See [Neon](#neon) below.
- **Cloudinary** for all uploads via `@payloadcms/plugin-cloud-storage` with
  the custom Cloudinary adapter in `src/lib/cloudinary-adapter.ts`. Payload v3
  ships no first-party Cloudinary adapter, so this adapter implements the
  plugin's adapter contract against the Cloudinary SDK and stores
  `public_id` (`cloudinaryPublicId`) and `secure_url` (`cloudinarySecureUrl`)
  on every media document. See [Cloudinary](#cloudinary).
- **Brevo** transactional email (invites, verification, password reset,
  access-expiry warnings) via `@payloadcms/email-nodemailer` on Brevo SMTP
  (`smtp-relay.brevo.com:587`). See [Brevo](#brevo).
- **KaTeX** for maths, **Zod** for custom API input validation, **math.js**
  for algebraic marking, **shadcn/ui + Radix + lucide-react + sonner** for the
  design system, **react-hook-form** for forms, **Recharts** for charts.

## Getting started — run it locally first

The project is built to be developed **locally with no external services**,
and to pick the real services up later by changing only environment
variables (no code changes). Locally:

| Required thing | Local behaviour | Added later by |
| --- | --- | --- |
| Database (Neon) | Local PostgreSQL in Docker — same engine, same migrations | Setting `DATABASE_URI` to the Neon URL |
| Uploads (Cloudinary) | Stored on disk by Payload | Setting the three `CLOUDINARY_*` vars |
| Email (Brevo) | Logged to the server console; invite links printed there and returned by the invite API in development only | Setting `BREVO_SMTP_USER` / `BREVO_SMTP_PASS` |
| GitHub import | Bundled sample data in `data/github/` | Setting `GITHUB_REPO_URL` |

Check what is currently configured at any time: `GET /api/app/dev-status`.

```bash
# One command: local Postgres (Docker) + .env + migrations + seed
npm run setup:local

# …or step by step:
docker compose up -d db   # local PostgreSQL (data kept in the pgdata volume)
npm install               # or: pnpm install
npm run migrate           # apply the migration in src/migrations/
npm run seed              # import curriculum/questions + demo organizations
npm run dev               # http://localhost:3000
```

No Docker? Install PostgreSQL 16 locally, create a database, and set
`DATABASE_URI` in `.env` to it — the rest of the commands are the same.
`scripts/setup-local.sh` also accepts that setup: if Docker Compose is
absent it checks for a running local Postgres instead.

> **Node version:** Payload 3.94 requires Node `^22.23.5 || ^24.22.3 || >=26.13.1`.
> The sandbox used here had Node 24.22.1, which only warns (`EBADENGINE`) and
> still runs; use 24.22.3+ in production.

First run: sign in at `/admin` (or `/login`) as the super admin created
by the seed bootstrap — see below. The seed also creates demo accounts —
see [Seed data](#seed-data).

### Super-admin bootstrap

Payload's admin "create first user" screen only works while the users
collection is empty, and the seed creates demo users, so the super-admin
account is created from environment variables instead:

```bash
SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='a-strong-password' npm run seed
# …or any time afterwards, without re-seeding:
SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='a-strong-password' npx tsx scripts/bootstrap-super-admin.ts
```

It is created only when no `superAdmin` exists yet, and is never created
with a default password: if the variables are unset, the seed logs a
warning and creates no super admin.

## Neon

Local development uses the same PostgreSQL engine via Docker (see
[Getting started](#getting-started--run-it-locally-first)). When you are
ready to move the database to Neon, it is only a configuration change:

1. Create a project at <https://neon.tech> (free tier is enough to start).
2. Copy the **pooled** connection string from the dashboard and set it as
   `DATABASE_URI` (keep `?sslmode=require`).
3. Run migrations against it:

```bash
npm run migrate          # apply pending migrations
npm run migrate:create   # after changing a collection, generate a new migration
npm run migrate:status   # show applied / pending migrations
```

Migrations live in `src/migrations/` and are generated by Payload from the
collection schema — do not hand-edit them. The initial migration
(`20261205_102658_initial`) creates every Increment 1 table.

## Cloudinary

1. Create an account at <https://cloudinary.com> and copy the cloud name,
   API key and API secret from the dashboard.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

Uploads (question images, diagrams, mark-scheme PDFs, org logos) go to
`elite-exam-prep/<collection>/<filename>`; PDFs upload as `raw` resources,
images as `image`. If the three variables are absent, the cloud-storage
plugin is disabled and Payload falls back to local storage — development
only; set them before any real use. Files uploaded while local stay on
disk; re-upload them through the admin panel after switching to
Cloudinary if they need to live there.

> **Verified in this workspace:** the app was run end to end against a
> local PostgreSQL with Cloudinary and Brevo unset (local storage +
> console email). See the verification note at the bottom of this file.

## Brevo

1. Create an account at <https://www.brevo.com>, verify a sender domain/address.
2. Dashboard → Settings → SMTP & API → create SMTP credentials.
3. Set `BREVO_SMTP_USER`, `BREVO_SMTP_PASS` and `EMAIL_FROM`
   (e.g. `Elite Exam Prep <noreply@yourdomain.com>`).

The same transport is used by Payload's own verification / password-reset
emails and by the invite route (`src/lib/email.ts`, `src/app/(frontend)/api/invites/route.ts`).
Without Brevo credentials the app still starts; sending is skipped with a
console warning so local development is not blocked. The full invite link
is printed to the server console, and — in development only — returned by
the invite API response and shown in the portal's invite form, so the
invite → accept → practise flow can be tested end to end with no email
account at all. Once Brevo is configured the link travels by email only.
Access-expiry warning emails are
built by `accessExpiryEmail` in `src/lib/email.ts` and are wired to the
30-day-expiry list on the super-admin overview — sending them on a schedule
is a later-increment job (see `docs` note in the code).

## Seed

```bash
npm run seed          # import + demo organizations
npm run seed:dry      # validate mappings, write nothing
GITHUB_REPO_URL=https://github.com/<owner>/<repo> npm run seed
npm run seed -- --repo https://github.com/<owner>/<repo>
```

### Import data from GitHub

The seed reads the source repo's data files through Payload's Local API and
uploads referenced images to Cloudinary. It tries, in order:

1. `https://raw.githubusercontent.com/<owner>/<repo>/<main|master>/data/<file>.json`
   (and the repo root),
2. the bundled sample in `data/github/` — used when no repo URL is configured
   or the remote fetch fails.

Expected files: `qualifications.json`, `boards.json`, `subjects.json`,
`topics.json`, `papers.json`, `questions.json` (a single `curriculum.json`
containing all six keys is also accepted). The mapping from source shapes to
Payload payloads is pure and unit-tested in `src/lib/import-mapper.ts`;
records whose references cannot be resolved are **skipped with a reason**,
never created with a dangling relationship.

**Idempotent:** curriculum and questions are upserted by `slug`, users by
email, classes by name+organization, grants by organization+subject. Re-running
the seed updates changed records and logs `created / updated / skipped` per
collection. The original brief's repo URL was the placeholder
`[GITHUB REPO URL]` — set the real URL in `GITHUB_REPO_URL` (see
`.env.example`); until then the bundled sample data (3 qualifications,
4 boards, 3 subjects, 8 topics, 3 papers, 8 questions) seeds a working
platform.

### Seed data

- **Demo institute** — `Demo Institute` (orgAdmin `manager@demo-institute.example`,
  teacher `teacher@demo-institute.example`, one class, three students),
  grant: 10 seats, 1 year.
- **Demo independent teacher** — `Ms. Rivera — Independent Maths`
  (`rivera@example.com`, one class, two students), grant: 5 seats.
- A few demo attempts, recorded through the Learning Record Service, so
  mastery labels show on the dashboards immediately.
- Published study content for A-Level Mathematics / Algebra — one lecture
  outline, one lecture, one set of notes, one 3-question quiz and one past
  paper — plus one quiz attempt (2/3) and two completions for Sara, so the
  study library, quiz history and progress views are populated.
- One exam-access grant **per subject** for each demo organization (3
  subjects × 2 orgs), so demo students can see every seeded question.
  A single grant for the first subject would have hidden the other
  subjects' questions.

Demo password for every seeded account: `Demo1234!` — change these before
any real use. The seed prints the accounts at the end.

## Access control (server-side, never only in the UI)

Payload `access` functions in `src/collections/*` delegate to the pure rules
in `src/lib/access-rules.ts` (unit-tested in `tests/access-rules.test.ts`):

- `superAdmin`: everything.
- `orgAdmin` / `teacher`: only rows where `organization` is their organization.
  Teachers see only students in their own classes; orgAdmins see the whole org.
- `student`: reads only **active** questions whose subject is covered by an
  exam-access grant of their organization that is active and in date; reads
  only **published** study content under the same grant rule, with quiz
  answer keys stripped by the server routes; reads
  and creates only their own bookmarks and attempts.
- `correctAnswer` and `workedSolution` are hidden from students by
  field-level access and revealed only by the marking route, after submission.
  The multi-part `parts` field carries per-part answers and has the same
  student-hiding rule. The library topic filter is confined to topics covered
  by the student's live grants — an ungranted topic yields no rows.
- A suspended organization or an expired grant removes access to content;
  history (attempts, mastery) is kept.
- **Seat limit:** new student invites/activations are blocked once an
  organization reaches the `seatLimit` for the relevant grant (enforced in
  the invite route and on reactivation, and tested).
- **Independent teacher:** exactly one staff user (the orgAdmin); teacher
  invites are rejected for `independentTeacher` organizations (enforced in
  the invite route and tested).

## Marking & mastery

Marking runs only in `POST /api/practice` (`src/lib/marking.ts`):

- **Numeric:** correct iff `|value − expected| ≤ tolerance × max(1, |expected|)`.
- **MCQ:** the submitted option id must equal the expected option id.
- **Algebraic:** both expressions are evaluated with math.js at 5 random
  values and must agree within `1e-6` at every sample.
- Invalid input (unparsable, non-finite) is rejected with HTTP 422, not
  marked wrong.

Every attempt goes through the **Learning Record Service**
(`src/lib/learning-record.ts`): the attempt is saved (deduplicated on
`clientAttemptId`), then mastery is recalculated as recency-weighted
accuracy — the *k*-th most recent attempt has weight `0.9^k` — and upserted
into `topicPerformance`. Labels: fewer than 3 attempts → *Insufficient
data*; below 50% → *Weak*; 50–75% → *Developing*; 75%+ → *Secure*.
Labels always render with both a colour and text (`MasteryBadge`).

## Project structure

```
payload.config.ts            Payload config: Postgres, Brevo email, Cloudinary storage
src/
  collections/               Payload collections + access functions
    Users.ts Organizations.ts ExamAccess.ts Classes.ts Invites.ts
    Curriculum.ts            qualifications / boards / subjects / topics / papers
    PastPapers.ts            pastPapers: one row per source PDF (QP/MS), grant-scoped, extractedText superAdmin-only
    Media.ts Questions.ts    Learning.ts (bookmarks, attempts, topicPerformance)
    StudyContent.ts          lectures, learningContents (draft/published + snapshot),
                             quizAttempts, completions
    helpers.ts               actorFromReq / org-scoped access helpers
  lib/
    access-rules.ts          pure access rules (tested)
    marking.ts mastery.ts    marking + mastery (tested)
    learning-content.ts      study-content schema (v1), projection, quiz
                             grading, revision guard (tested)
    study.ts                 grant-scoped study loading + per-item gate
    learning-record.ts       Learning Record Service
    validation.ts            Zod schemas for custom API inputs
    import-mapper.ts          GitHub data -> Payload payloads (tested)
    cloudinary-adapter.ts    Cloudinary adapter for the cloud-storage plugin
    email.ts                 Brevo SMTP helpers
    grants.ts                live-grant + seat-count helpers for routes/pages
    auth.ts payload.ts       session user + Payload Local API client
  app/
    (payload)/               Payload admin + REST/GraphQL routes
    (frontend)/
      page.tsx login/        landing + sign-in
      app/                   student app (/app)
      portal/                institute / teacher portal (/portal)
      api/app/               questions, practice, invites, progress, me,
                             bookmarks, study (library, complete, attempts,
                             import), dev-status, users/:id/status
                             (suspend/reactivate) — namespaced so they
                             never collide with Payload's own /api/* routes
  components/                KaTeX rendering, practice form, study quiz runner
                             + complete button, portal forms,
                             admin KaTeX preview field + overview + import views
  seed/github.ts             GitHub/local data loading for the seed
scripts/seed.ts              pnpm seed — idempotent import + demo orgs
scripts/import-past-papers.ts  pnpm import:past-papers — partner past-paper PDFs (draft, deduped by paperKey)
data/github/                 bundled sample data (fallback import source)
src/migrations/              Payload migrations (Neon)
tests/                       Vitest: marking, mastery, access rules, import mapper,
                             learning content (schema, projection, grading, access)
```

Later modules belong in the same shape: a collection in `src/collections/`,
its rules in `src/lib/access-rules.ts`, a route under `src/app/(frontend)/api/`,
a page under `src/app/(frontend)/app/` or `portal/`, and tests in `tests/`.

## Tests & checks

```bash
npm test            # Vitest — unit tests for the pure lib modules (marking,
                    # mastery, session builder, review schedule, rate limit,
                    # at-risk, digest, AI gateway, access rules, import, …)
npm run test:e2e    # Playwright — invite → accept → 5-question session →
                    # summary; teacher heatmap + CSV; access isolation;
                    # superAdmin grant → portal. Needs a running dev server
                    # (started automatically) and `npm run seed` first.
npm run smoke       # E2E smoke test against a running dev server (needs `npm run seed` first)
npm run verify:services  # Check Postgres, Cloudinary and Brevo (pass/fail each)
npm run typecheck   # tsc --noEmit
npm run build       # next build (regenerates the Payload import map first)
```

Verified in this workspace, against a local PostgreSQL with Cloudinary
and Brevo unset (local storage + console email — the local-first setup
above): 54/54 tests pass, `tsc` is clean, `next build` succeeds, all three
migrations apply to a fresh database, `npm run seed` creates the full
demo dataset (including published study content), and `npm run smoke`
(scripts/smoke-test.mjs, 34 checks) passes end to end — student login,
grant-scoped library with answers hidden, server-side marking (422 on
invalid input), invite creation with the dev accept link, invite
acceptance, both portals rendering, study library with answer keys hidden
until after a graded quiz submission (with dedupe + stale-revision
rejection), superAdmin-only JSON import, and admin-panel separation
(no link from the landing page; students/orgAdmins redirected to the admin
login; superAdmin loads the panel).
The admin panel (`/admin`) also renders and a bootstrapped super admin
can sign in. Brevo/Cloudinary/Neon themselves were not exercised here
(no credentials were available); adding them is the env-var change
described at the top of `.env.example` — run `npm run migrate && npm run seed`
once against your own Neon project before first use.

## Out of scope (later increments)

AI mistake analysis, exam simulation, heatmap, revision planner, mock exam
builder, video, gamification, formula sheets, voice tutor, offline mode,
payments.
