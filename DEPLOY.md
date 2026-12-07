# Deploying Elite Exam Prep to Vercel

This app is a standard Next.js 16 + Payload CMS 3 app. Vercel auto-detects
Next.js. `vercel.json` only schedules the weekly digest cron (Monday 08:00
Asia/Karachi). What deployment actually needs is a hosted database and the
environment variables below — the code itself already builds clean locally
(see `ITERATION_LOG.md` for the latest verified test/build counts).

## Blockers before you deploy

1. **A Neon database.** The app cannot run on Vercel without Postgres. Local
   Postgres does not work from Vercel.
2. **A Vercel account and a GitHub repo.** Vercel deploys from a Git repo.
   The project is a Git repo locally (committed; `.env` ignored) with no
   remote yet — push it to GitHub first (step 2 below assumes the first
   commit already exists; add and commit any newer work before pushing).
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
2. Framework preset: **Next.js** (auto-detected). Leave build/install
   commands at their defaults (`npm install`, `next build`).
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

## 5. Migrate + seed the Neon database (from your own machine)

Vercel does not run migrations for you. Run them once against Neon before
first use, from a terminal where this repo is checked out:

```bash
DATABASE_URI='<your Neon pooled string>' \
PAYLOAD_SECRET='<same secret as in Vercel>' \
npm run migrate

# Seed demo curriculum + demo accounts + super admin (optional but
# recommended for a first look):
DATABASE_URI='<your Neon pooled string>' \
PAYLOAD_SECRET='<same secret as in Vercel>' \
SUPERADMIN_EMAIL='you@example.com' SUPERADMIN_PASSWORD='<strong password>' \
APP_URL='<your Vercel URL>' \
npm run seed
```

Re-run `npm run migrate` (never re-run the full seed blindly) whenever a new
migration is added in a later increment.

## 6. Deploy, then fix APP_URL and redeploy

1. Deploy in Vercel.
2. Copy the deployment URL, set `APP_URL` in Vercel to exactly that URL,
   and **redeploy** (Deployments → ⋯ → Redeploy). Payload's CSRF check
   rejects cookie logins from any other origin, so a wrong `APP_URL`
   shows up as logins failing even with the right password.
3. Verify: open `<your URL>/login`, sign in as the super admin at
   `<your URL>/admin`, and check `GET <your URL>/api/app/dev-status`
   (it reports booleans only — whether email/storage are configured).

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
  only if you ran the seed. Change or remove them before real use.
- **No payments, AI tutor, or video** in this increment — those remain
  out of scope / partners' scope as documented in the README.
