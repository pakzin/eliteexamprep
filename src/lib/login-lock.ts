/**
 * Login lock duration (Payload `maxLoginAttempts` / `lockTime` on the
 * users collection). Production default is 15 minutes, matching the
 * documented "login 5/15 min" preset (RATE_LIMITS.login).
 *
 * `LOGIN_LOCK_MS` exists for one purpose only: end-to-end proof that
 * the lock actually releases. Waiting out a real 15-minute lock in
 * a test run is impractical, so the Playwright dev server sets a
 * few seconds; the mechanism (Payload's `lockUntil` check) is
 * identical, and the default stays pinned by test. Never set this
 * in production.
 */

export const LOGIN_LOCK_DEFAULT_MS = 15 * 60 * 1000

export function loginLockMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.LOGIN_LOCK_MS
  if (raw === undefined || raw === '') return LOGIN_LOCK_DEFAULT_MS
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return LOGIN_LOCK_DEFAULT_MS
  return Math.floor(parsed)
}
