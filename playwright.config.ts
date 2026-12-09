import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests against a seeded local database. The dev server
 * is started automatically (reuse an already-running one when
 * present). Requires the seed to have run: `npm run seed`.
 * Uses http://localhost:3000, not 127.0.0.1 — Payload's CSRF
 * check rejects cookie auth from other origins.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000/api/health',
    reuseExistingServer: true,
    timeout: 180_000,
    // Test-only secret so the weekly-digest journey can exercise the
    // CRON_SECRET check locally. Never a real secret; the dev server
    // here has no Brevo credentials, so no email is ever sent.
    // LOGIN_LOCK_MS shortens the 15-minute login lock to 3 seconds so
    // the lock-release journey can wait it out (see src/lib/login-lock.ts).
    env: { CRON_SECRET: 'e2e-test-cron-secret', LOGIN_LOCK_MS: '3000' },
  },
})
