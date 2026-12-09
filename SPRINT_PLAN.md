# Sprint plan — Elite Exam Prep

Ordered by the user's direction (2026-12-08): **features working first,
security later.** Security work is parked in Sprint 4 on purpose — not
forgotten. The critical security fixes from Phase 5 (rate-limit presets
proven live, access-rule tests for all 25 collections, the multi-part
answer leak, and the grant-scope filter bypass) are already shipped; Sprint 4
holds only the deferred remainder.

Every sprint follows the same definition of done: typecheck clean,
`npm test` green with exact counts, production build clean, Playwright
journeys green, honest section in `ITERATION_LOG.md` (built / tested /
not done), fresh verified zip, and a push only with the user's approval
for that push. No stack changes, no rewrites, one new migration per
schema change via `npm run migrate:create`, never edit an existing
migration.

## Sprint 1 — Go live (features working on the real site) — PARTLY DONE 2026-12-08

Go-live was completed in the cloud, with no local-PC migrate/seed step:
Vercel runs `npm run migrate` at build time (`vercel.json` build command
`npm run migrate && npm run build`), and the one-time seed ran in the
first successful build, then was removed from the build command.

1. **Upload the 6 images to GitHub** (user). DONE 2026-12-08 — commits
   `97e5fdd1` (favicon + `og.png`) and `1ed0082c` (4 landing
   screenshots), verified on `main`.
2. **Migrate + seed against Neon.** DONE 2026-12-08, via Vercel builds,
   not a local PC. The Neon database (project `my-first-project`,
   branch `production`, database `neondb`) was verified empty (zero
   tables) before go-live. The first build (deployment
   `dpl_6e9AGG5gW7qD5GizzRUy6Dv6Fg1P`) ran all 7 migrations, then the
   seed failed because `SUPERADMIN_PASSWORD` in Vercel was shorter
   than 8 characters. After the user replaced that value in Vercel,
   deployment `dpl_E4netdb7w4wZdn8eUSDq7KBuTf9n` (commit `1ed0082c`)
   reached READY with migrate + seed complete: 2 organizations,
   8 users, 2 classes, 6 exam-access grants, 85 questions, 2
   assignments. Push 2 (commit `3a563fc8`, migrate-only build) then
   deployed as `dpl_5gSxAQ9wiZAHp7WWv4qu3NKbDwAF` (READY). Two
   non-fatal audit-log insert warnings during the seed remain
   uninvestigated.
3. **Live verification** (Muse). PARTLY DONE 2026-12-08 — `/api/health`
   HTTP 200 (rechecked 2026-12-08 21:02 UTC, database responding in
   7ms), homepage HTTP 200, all landing/OG images HTTP 200, and Sara's
   demo login HTTP 200 with the student role. Teacher and manager
   accounts were created by the seed (8 users) but their live logins
   were not individually rechecked in that run. The full 5-minute
   click-through (Today → session → summary → mistakes → heatmap →
   assign → student sees it → CSV invite → admin overview) has not
   been run end to end on the live site. The OCR page (`/admin/ocr`,
   deployed with commit `89552b29`) was opened live under a super
   admin session on 2026-12-08 and renders; running a real paper
   through OCR and saving a reviewed question live is still unproven.
4. **Cloudinary + Brevo credentials in Vercel** (user supplies via
   proper secure flows; Muse verifies via `/api/app/dev-status`).
   NOT DONE — without them, uploads do not persist on Vercel and
   invite/reset emails do not send. Both are pilot features, not
   polish.
5. **Change demo passwords** (`Demo1234!`) before any real student
   accounts exist. NOT DONE.

Exit criteria: health ok (done), all three demo roles sign in live
(Sara done; teacher/manager not individually rechecked), images render
on the landing page (done), one invite email path proven (Brevo) or
honestly logged as unproven (not done — Brevo not configured).

## Sprint 2 — Pilot feature gaps (code, sandbox first) — DONE 2026-12-08

Feature and UX items carried forward from the whole-upgrade remainder
list in `ITERATION_LOG.md`. No security items. Full honest report in
`ITERATION_LOG.md` ("Sprint 2" section). Verified: typecheck clean,
240/240 Vitest across 22 files, production build clean, 25/25 Playwright
journeys (19 existing + 6 new), `verify:services` Database PASS,
Cloudinary/Brevo SKIPPED. Fresh zip + push still need the user's
approval for that specific push (not done by the coordinator).

1. **60-student heatmap load.** DONE (measured, no fix). Throwaway
   60-student class (1,440 attempts): rows visible 12.3s/18.5s/19.6s
   on the warm dev server under parallel-stream contention, vs 10–21s
   for the 3-student page — the numbers do not isolate the heatmap,
   so no fix was made and `heatmap-grid.tsx` is untouched. Temp data
   deleted. Production timing unproven.
2. **Per-class links on `/portal/classes`.** DONE — class names link
   to `/portal/classes/[id]`; e2e journey added.
3. **Onboarding + tour "seen" persisted server-side.** DONE — new
   `GET`/`PATCH /api/app/preferences` route + `users.ui_preferences`
   JSON field via migration `20261208_185053`; localStorage is
   fallback-only. Cross-reload and cross-context (fresh login)
   persistence proven by e2e journeys. 9 new unit tests.
4. **Weakest-topic join fix.** DONE — scoped by class id via
   `weakest-topic.ts` (7 new unit tests, incl. same-name-classes
   regression). The same bug in the weekly-digest route was also
   fixed by the coordinator (`classIds` scoping).
5. **Maths symbol toolbar keyboard pattern.** DONE — 1 Tab stop
   (measured before: 18, not 17 as the brief said; the `SYMBOLS`
   array has 18 entries), arrow-key navigation with wrap, Home/End,
   Escape returns focus. Proved by Playwright probes + e2e journey.
6. **Admin views dark-mode / 375px pass.** DONE (probed; one fix).
   All admin views probed at 375px in light + dark: no page-level
   overflow; list tables scroll in their wrappers (Payload design).
   The one fixable defect — hardcoded light colours in the
   create-organization wizard — was fixed with Payload theme vars
   and is guarded by a dark-mode e2e journey. Payload's own chrome
   cannot be restyled from app code (logged honestly).
7. **Importer preview columns.** DONE — preview shows Command word,
   Skills, and Est. minutes; e2e journey proves the values survive
   import onto the created question.
8. **`force-dynamic` per-route audit.** DONE — layout-level export
   removed after auditing all 5 pages without their own export.
   Build route table: `/`, `/privacy`, `/terms`, `/verify`,
   `/reset-password` static; `/app`, `/portal`, `/login`,
   `/forgot-password` stay dynamic. Full e2e re-run: 25/25.

Exit criteria: same gates as above, plus a 60-student measurement
recorded (number, not a claim), and a fresh zip + push.

## Sprint 3 — Reliability and measurement — DONE WITH HONEST LIMITS 2026-12-08

Verified independently by Muse on the final tree: typecheck clean,
331/331 Vitest across 35 files (includes tutor tests), production
build clean. Digest catch path, library grant-scope guard and login
auto-unlock mechanism proven (15-minute window itself not waited
out; test-pinned). Lighthouse actually run on the production build:
`/` 91, `/app` 97, question screen 95 (Performance/Accessibility);
mobile preset unproven. Screen-reader pass NOT done (needs the
user's machine). Sentry NOT exercised (no DSN). No single all-green
full e2e run in the sandbox (environment instability across runs;
every spec passed at least once; targeted Sprint 3 proofs 5/5).
Full honest report in `ITERATION_LOG.md`.

Proving things that are currently code-reviewed or unmeasured. Still
features-working, not security.

1. **Digest catch path, staged failure.** Stage one failing org and
   prove the run continues and records `digestsFailed`.
2. **Library grant-scope guard, live probe.** The page-level guard is
   code-reviewed only; the API route guard was live-proven in Phase 5.
3. **Login auto-unlock, waited out.** Prove the 15-minute lock
   actually releases (config is test-pinned today).
4. **Lighthouse.** Run it (no binary existed in the sandbox) and fix
   Performance / Accessibility below 90 on `/`, `/app`, and the
   question screen. No scores claimed until actually run.
5. **Real screen-reader pass.** Cannot be done from the sandbox;
   needs the user's machine/device. Keyboard-only session was proven;
   a screen reader was never available.
6. **Sentry exercised.** Only when the user supplies a DSN; inertness
   without one is already proven.

## Sprint 4 — Security (later, as directed) — DONE WITH REVERT AND REMAINDERS 2026-12-08

Dead helpers removed/rewritten scope-checked, parts-rule guard,
audit actor/IP (with NULL limits), and access-rule re-audit with
fixes G1–G4, S3, S9 done; structural remainders G5/G6 logged as
needing schema/product decisions. Proxy expired-token JWT
verification was ATTEMPTED AND REVERTED: the verifier passed unit
tests but could not verify a real Payload-accepted token externally,
and shipping it would have bounced every signed-in user to login;
`src/proxy.ts` keeps the presence-only check. Full honest report in
`ITERATION_LOG.md`.

Parked until Sprints 1–3 are done. Do not pull these forward without
the user asking.

1. **Proxy expired-token case.** JWT validation in the proxy would
   need `jose` or hand-rolled HMAC. Layouts already redirect safely,
   so this is hardening, not a fix for broken behaviour.
2. **Dead helpers.** Remove `canAccessOrgRow` / `canAccessOwnRow` /
   `canStudentReadAssignment`, or rewrite safely.
   `canStudentReadAssignment` returns `true` for any orgAdmin/teacher
   with no org/class check and must NOT be wired in as-is.
3. **`parts`-rule guard for future reads.** Any future server read of
   questions without `overrideAccess` in student context would lose
   part text. Add a guard or CI grep test so it cannot regress
   silently.
4. **Audit actor/IP for Local API writes.** Currently NULL; record
   them where the write path allows.
5. **Access-rule re-audit** after all Sprint 2–3 changes, with tests.

## Out of scope (unchanged)

Exam simulation, revision planner, mock exam builder, video,
gamification, formula sheets, voice tutor, offline mode, payments,
broader AI mistake analysis, Better Auth / Neon managed Auth, and any
stack change. The narrow off-by-default AI hint gateway stays as
commissioned; it is not expanded without being asked.
