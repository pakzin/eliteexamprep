# Deploying Elite Exam Prep to Vercel

This app is a standard Next.js 16 + Payload CMS 3 app. Vercel auto-detects
Next.js. `vercel.json` schedules the weekly digest cron (Monday 08:00
Asia/Karachi) **and** overrides the build command to run Payload migrations
before the build: `npm run migrate && npm run build`. What deployment
actually needs is a hosted database and the environment variables below —
the code itself already builds clean locally (see `ITERATION_LOG.md` for
the latest verified test/build counts).

## Live state (2026-12-08, verified)

The app is live at https://elite-exam-rm2q.vercel.app/ (Vercel project
`elite-exam-rm2q`, GitHub repo `pakzin/eliteexamprep`). Migrations now run
automatically on every Vercel build, so no manual migrate step is needed
for routine deploys. The one-time seed ran during the first successful
go-live build (deployment `dpl_E4netdb7w4wZdn8eUSDq7KBuTf9n`, from commit
`1ed0082c`): it created 2 organizations, 8 users, 2 classes, 6 exam-access
grants, and 85 questions. The seed was then removed from the build command
(commit `3a563fc8`, deployment `dpl_5gSxAQ9wiZAHp7WWv4qu3NKbDwAF`, READY),
so later deploys run migrate only. `/api/health` returned HTTP 200 on
recheck (2026-12-08 21:04 UTC, databaseMs 87), and `/admin/ocr`
returned HTTP 200 after the OCR push (commit `89552b29`).

Still open before a real pilot: Cloudinary and Brevo are not configured
(uploads do not persist on Vercel, invite/reset emails do not send), the
demo passwords are still `Demo1234!`, and the two non-fatal audit-log
insert warnings seen during the seed have not been investigated. See
`SPRINT_PLAN.md` Sprint 1 for the remaining checklist.

## Blockers before you deploy

1. **A Neon database.** The app cannot run on Vercel without Postgres. Local
   Postgres does not work from Vercel.
2. **A Vercel account and the GitHub repo.** Vercel deploys from GitHub.
   The repo is `pakzin/eliteexamprep` (main branch); Vercel already
   imports it as project `elite-exam-rm2q`, so routine deploys happen
   automatically on every push to main.
3. **The env vars below.** None of them are in this repo (`.env` is gitignored
   and local-only). They must be set in Vercel's dashboard, never committed.

## 1. Create the Neon database

1. Create a project at https://neon.tech.
2. Copy the **pooled** connection string. It looks like:
   `postgresql://<user>:<password>@<host>/<database>?sslmode=require`
3. Keep it for step 4, and for running migrations from your own machine in
   step 5. Use the pooled string: Payload opens a pool, and serverless
   functions must not exhaust direct connections.

## 2. Push the code to GitHub

From your own machine, in `~/workspace/elite-exam-prep` (or wherever you
keep this project):

```bash
git init
git add .
git commit -m "Elite Exam Prep: core platform + study content"
git branch -M main
git remote add origin <your GitHub repo URL>
git push -u origin main
```

Do not commit `.env`. `.gitignore` already excludes it.

## 3. Import the repo in Vercel

1. In Vercel: **Add New → Project → Import** the GitHub repo.
2. Framework preset: **Next.js** (auto-detected). Do not leave the build
   command at the default: `vercel.json` in the repo overrides it to
   `npm run migrate && npm run build`, so migrations run on every deploy.
   Root directory: the repo root (where `package.json` lives).
3. Do not deploy yet — set the env vars first (step 4). The build needs
   `DATABASE_URI` set, because Payload initialises the Postgres adapter
   during the build.

## 4. Set these env vars in Vercel (Project → Settings → Environment Variables)

| Variable | Value / notes |
|---|---|
| `DATABASE_URI` | Neon pooled connection string from step 1 |
| `PAYLOAD_SECRET` | A long random string. Generate one, e.g. `openssl rand -base64 32`. Never reuse the local one from `.env`. |
| `APP_URL` | First deploy: leave as your Vercel URL once known (e.g. `https://elite-exam-prep.vercel.app`), then redeploy — see step 6. Payload uses it for CSRF/CORS and for absolute links in emails, so it must match the real deployment URL exactly. |
| `SUPERADMIN_EMAIL` | Email for the super admin account created by the seed/bootstrap |
| `SUPERADMIN_PASSWORD` | Strong password for that account |
| `CLOUDINARY_CLOUD_NAME` | Optional for now. Without all three Cloudinary vars, uploads fall back to local disk storage, which does not persist on Vercel — set these before real use. |
| `CLOUDINARY_API_KEY` | Optional for now, see above |
| `CLOUDINARY_API_SECRET` | Optional for now, see above |
| `BREVO_SMTP_USER` | Optional for now. Without Brevo, invite/auth emails are not sent; invite links are only returned by the API in non-production. Set this + the next two before real use. |
| `BREVO_SMTP_PASS` | Optional for now, see above |
| `EMAIL_FROM` | e.g. `Elite Exam Prep <noreply@yourdomain.com>` |
| `GITHUB_REPO_URL` | Optional. Leave blank to seed from the bundled sample data in `data/github/`. The original brief's repo URL was a placeholder and was never supplied. |
| `CRON_SECRET` | Required for the weekly digest. Set a long random value (e.g. `openssl rand -hex 32`). Vercel Cron sends it automatically as `Authorization: Bearer <CRON_SECRET>` when the variable exists in the project; the route rejects requests without it. |
| `SENTRY_DSN` | Optional. Error monitoring is a no-op without it. |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | Optional. AI hints stay hidden unless `AI_API_KEY` is set. |

Set them for **Production** (and Preview if you want preview deploys to work).

## 5. Migrate + seed the Neon database

Migrations run automatically during the Vercel build (see the
`vercel.json` build command above), so for the live project there is no
separate migrate step: push, let Vercel build, and check the build logs
for the migration output. Do not hand-create tables in the Neon SQL
Editor — hand-made tables will not match the migration records and can
break later migrations; the SQL Editor is safe only for read-only
inspection.

The seed is a one-time, first-deploy operation only, and it is **not**
in the build command. It ran once during the go-live build on
2026-12-08 (see "Live state" above). To run it manually — for a fresh
database, or locally against a local Postgres — from a terminal where
this repo is checked out:

```bash
DATABASE_URI='<your Neon pooled string>' \
PAYLOAD_SECRET='<same secret as in Vercel>' \
npm run migrate

# Seed demo curriculum + demo accounts + super admin (first run only):
DATABASE_URI='<your Neon pooled string>' \
PAYLOAD_SECRET='<same secret as in Vercel>' \
SUPERADMIN_EMAIL='you@example.com' SUPERADMIN_PASSWORD='<strong password, 8+ characters>' \
APP_URL='<your Vercel URL>' \
npm run seed
```

Notes:

- The seed creates the super admin account only if none exists yet.
  Changing `SUPERADMIN_PASSWORD` in Vercel afterwards does **not** reset
  the password of the account already created — a forgotten super admin
  password needs a different reset method, not just a new env value.
  Never paste a password or connection string into chat.
- The seed is idempotent by slug/email (re-running it updates rather
  than duplicating demo data), but do not re-run the full seed against
  the live database once real users exist.
- The first go-live attempt failed at the seed step because the
  `SUPERADMIN_PASSWORD` set in Vercel was shorter than 8 characters,
  even though all migrations had succeeded. Set a strong 8+ character
  password before the first deploy that includes the seed.

## 6. Deploy, then fix APP_URL and redeploy

1. Deploy in Vercel.
2. Copy the deployment URL, set `APP_URL` in Vercel to exactly that URL,
   and **redeploy** (Deployments → ⋯ → Redeploy). Payload's CSRF check
   rejects cookie logins from any other origin, so a wrong `APP_URL`
   shows up as logins failing even with the right password.
3. Verify: `GET <your URL>/api/health` returns HTTP 200, open
   `<your URL>/login`, sign in as the super admin at
   `<your URL>/admin`, and check `GET <your URL>/api/app/dev-status`
   (it reports booleans only — whether email/storage are configured).
   The super admin panel has no link from the landing page, student app,
   or teacher portal by design; demo accounts cannot open `/admin`.

## Neon backup and restore

Neon keeps automatic backups (point-in-time recovery) on paid plans; the
Free plan keeps the most recent restore points for a short window — check
your project's **Backups** / **Restore** tab in the Neon dashboard for the
exact retention on your plan. The manual steps below work on any plan.

**Back up** (logical dump, from your own machine, with the pooled or
direct connection string — use the direct one for a large database):

```bash
pg_dump "<Neon connection string>" -F c -f elite-exam-prep-backup.dump
# or plain SQL: pg_dump "<Neon connection string>" > elite-exam-prep-backup.sql
```

Keep the dump file somewhere safe and never commit it (it contains user
data). Back up before every migration against production.

**Restore** into a fresh Neon database (create a new project/database
first, then restore into the empty one — never restore over the live
database unless you intend to replace it):

```bash
# Custom-format dump:
pg_restore -d "<new Neon connection string>" elite-exam-prep-backup.dump
# Plain SQL dump:
psql "<new Neon connection string>" < elite-exam-prep-backup.sql
```

After restoring, point `DATABASE_URI` at the restored database, run
`npm run migrate` (it should report nothing to do), and verify with
`GET /api/health` and a super-admin sign-in before switching `APP_URL`
traffic to it. Neon also supports branching: restore into a branch to
test a migration without touching production.

## Notes

- **Local uploads do not persist on Vercel.** Set the Cloudinary vars
  before letting real users upload anything (question images, logos).
- **Email does not work without Brevo.** Invites and password resets need
  the Brevo SMTP vars; otherwise students cannot receive invite links.
- **Demo accounts** (password `Demo1234!` for all, from the seed) exist
  on the live site from the 2026-12-08 seed. Change or remove them
  before real use.
- **Super admin password:** changing `SUPERADMIN_PASSWORD` in Vercel
  alone does not change the password of the super admin account the
  seed already created. Do not rely on the env value to recover a
  forgotten super admin password.
- **No payments, AI tutor, or video** in this increment — those remain
  out of scope / partners' scope as documented in the README.
