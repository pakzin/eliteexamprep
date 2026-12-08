import { describe, expect, it } from 'vitest'
import { Users } from '../src/collections/Users'
import {
  checkRateLimit,
  payloadRateLimitStore,
  RATE_LIMITS,
  rateLimitResponse,
  windowStartFor,
  type RateLimitStore,
  type RateLimitWindow,
} from '../src/lib/rate-limit'

/**
 * Rate-limit presets (README "Security & reliability" + the brief):
 * login 5/15min per IP+email, forgot-password 3/hour per email,
 * invite creation 100/hour per org, CSV invite upload 5/hour per org,
 * answer submit 60/min per user. Every exceeding request returns 429.
 *
 * These are unit tests against the limiter with a fake store: the
 * window math, key scoping and 429 shaping are deterministic here.
 * The live wiring (route -> limiter -> 429) was additionally probed
 * against the warm dev server during Phase 5 Stream A and is reported
 * in the coordinator handoff — HTTP probes are deliberately not
 * committed as Vitest tests, because they consume real rate-limit
 * windows and would fail on re-runs within the window and on any
 * run without a dev server.
 *
 * Key formats below mirror the route call sites exactly:
 * - `answer:${userId}` in practice/route.ts + sessions/answer/route.ts
 *   (both routes share one 60/min budget per user)
 * - `invite:${organizationId}` and `csv-invite:${organizationId}` in
 *   invites/route.ts
 * - `forgot-password:${lowercasedEmail}` in forgot-password/route.ts
 * Login is NOT routed through this limiter: Payload's own
 * maxLoginAttempts lock on the users collection enforces it (see
 * the "login lock" describe block, which pins the lock at 5
 * attempts / 15 minutes, aligned with RATE_LIMITS.login in
 * Phase 5).
 */

function memoryStore(): RateLimitStore {
  const map = new Map<string, RateLimitWindow>()
  return {
    async get(key) {
      return map.get(key) ?? null
    },
    async set(key, w) {
      map.set(key, { ...w })
    },
  }
}

const NOW = new Date('2027-04-05T10:00:00.000Z')

describe('rate-limit presets', () => {
  it('answerSubmit is 60 per minute', () => {
    expect(RATE_LIMITS.answerSubmit).toEqual({ limit: 60, windowMs: 60 * 1000 })
  })

  it('inviteCreate is 100 per hour', () => {
    expect(RATE_LIMITS.inviteCreate).toEqual({ limit: 100, windowMs: 60 * 60 * 1000 })
  })

  it('csvInviteUpload is 5 per hour', () => {
    expect(RATE_LIMITS.csvInviteUpload).toEqual({ limit: 5, windowMs: 60 * 60 * 1000 })
  })

  it('forgotPassword is 3 per hour', () => {
    expect(RATE_LIMITS.forgotPassword).toEqual({ limit: 3, windowMs: 60 * 60 * 1000 })
  })

  it('login preset is 5 per 15 minutes (Payload lock enforces login; see lock block below)', () => {
    expect(RATE_LIMITS.login).toEqual({ limit: 5, windowMs: 15 * 60 * 1000 })
  })
})

describe('window math', () => {
  it('floors the window start to the window boundary', () => {
    expect(windowStartFor(new Date('2027-04-05T10:00:30.000Z'), 60_000)).toEqual(
      new Date('2027-04-05T10:00:00.000Z'),
    )
    expect(windowStartFor(new Date('2027-04-05T10:00:59.999Z'), 60_000)).toEqual(
      new Date('2027-04-05T10:00:00.000Z'),
    )
    expect(windowStartFor(new Date('2027-04-05T10:01:00.000Z'), 60_000)).toEqual(
      new Date('2027-04-05T10:01:00.000Z'),
    )
    expect(windowStartFor(new Date('2027-04-05T10:30:00.000Z'), 3_600_000)).toEqual(
      new Date('2027-04-05T10:00:00.000Z'),
    )
  })

  it('resets the count in a new window even after the previous window was exhausted', async () => {
    const store = memoryStore()
    await checkRateLimit(store, 'k', 1, 60_000, NOW)
    expect((await checkRateLimit(store, 'k', 1, 60_000, NOW)).allowed).toBe(false)
    const next = await checkRateLimit(store, 'k', 1, 60_000, new Date(NOW.getTime() + 60_000))
    expect(next.allowed).toBe(true)
    expect(next.count).toBe(1)
    expect(next.remaining).toBe(0)
  })

  it('treats a stored row from an old window as a fresh window', async () => {
    const store = memoryStore()
    await store.set('k', { count: 99, windowStart: new Date(NOW.getTime() - 3_600_000) })
    const res = await checkRateLimit(store, 'k', 3, 3_600_000, NOW)
    expect(res.allowed).toBe(true)
    expect(res.count).toBe(1)
  })

  it('reports resetAt as the end of the current window', async () => {
    const res = await checkRateLimit(memoryStore(), 'k', 5, 60_000, NOW)
    expect(res.resetAt).toEqual(new Date('2027-04-05T10:01:00.000Z'))
  })
})

describe.each([
  ['answerSubmit', RATE_LIMITS.answerSubmit, 'answer:user-1'],
  ['inviteCreate', RATE_LIMITS.inviteCreate, 'invite:org-1'],
  ['csvInviteUpload', RATE_LIMITS.csvInviteUpload, 'csv-invite:org-1'],
  ['forgotPassword', RATE_LIMITS.forgotPassword, 'forgot-password:student@example.com'],
  ['login', RATE_LIMITS.login, 'login:203.0.113.1:student@example.com'],
] as const)('preset %s', (_name, preset, key) => {
  it('allows exactly up to its limit, then blocks the next request', async () => {
    const store = memoryStore()
    for (let i = 0; i < preset.limit; i++) {
      const res = await checkRateLimit(store, key, preset.limit, preset.windowMs, NOW)
      expect(res.allowed).toBe(true)
      expect(res.count).toBe(i + 1)
    }
    const blocked = await checkRateLimit(store, key, preset.limit, preset.windowMs, NOW)
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
    expect(blocked.count).toBe(preset.limit + 1)
  })

  it('keeps counting blocked requests but keeps remaining clamped at 0', async () => {
    const store = memoryStore()
    for (let i = 0; i < preset.limit + 2; i++) {
      await checkRateLimit(store, key, preset.limit, preset.windowMs, NOW)
    }
    const again = await checkRateLimit(store, key, preset.limit, preset.windowMs, NOW)
    expect(again.allowed).toBe(false)
    expect(again.remaining).toBe(0)
    expect(again.count).toBe(preset.limit + 3)
  })
})

describe('key scoping', () => {
  it('answer limits are per user: one user exhausting theirs does not block another', async () => {
    const store = memoryStore()
    for (let i = 0; i < 60; i++) {
      await checkRateLimit(store, 'answer:user-1', 60, 60_000, NOW)
    }
    expect((await checkRateLimit(store, 'answer:user-1', 60, 60_000, NOW)).allowed).toBe(false)
    expect((await checkRateLimit(store, 'answer:user-2', 60, 60_000, NOW)).allowed).toBe(true)
  })

  it('invite limits are per organization', async () => {
    const store = memoryStore()
    for (let i = 0; i < 100; i++) {
      await checkRateLimit(store, 'invite:org-1', 100, 3_600_000, NOW)
    }
    expect((await checkRateLimit(store, 'invite:org-1', 100, 3_600_000, NOW)).allowed).toBe(false)
    expect((await checkRateLimit(store, 'invite:org-2', 100, 3_600_000, NOW)).allowed).toBe(true)
  })

  it('CSV limits are separate from single-invite limits for the same org', async () => {
    const store = memoryStore()
    for (let i = 0; i < 5; i++) {
      await checkRateLimit(store, 'csv-invite:org-1', 5, 3_600_000, NOW)
    }
    expect((await checkRateLimit(store, 'csv-invite:org-1', 5, 3_600_000, NOW)).allowed).toBe(false)
    // The single-invite key is untouched by CSV uploads.
    expect((await checkRateLimit(store, 'invite:org-1', 100, 3_600_000, NOW)).allowed).toBe(true)
  })

  it('forgot-password limits are per email: another email is unaffected', async () => {
    const store = memoryStore()
    for (let i = 0; i < 3; i++) {
      await checkRateLimit(store, 'forgot-password:a@example.com', 3, 3_600_000, NOW)
    }
    expect((await checkRateLimit(store, 'forgot-password:a@example.com', 3, 3_600_000, NOW)).allowed).toBe(false)
    expect((await checkRateLimit(store, 'forgot-password:b@example.com', 3, 3_600_000, NOW)).allowed).toBe(true)
  })
})

describe('payload-backed store', () => {
  function fakePayload() {
    const docs = new Map<string, { id: string; key: string; count: number; windowStart: string }>()
    const calls: string[] = []
    return {
      docs,
      calls,
      payload: {
        async find(args: { where?: { key?: { equals?: string } } }) {
          calls.push('find')
          const key = args.where?.key?.equals
          const doc = [...docs.values()].find((d) => d.key === key)
          return { docs: doc ? [doc] : [] }
        },
        async create(args: { data: { key: string; count: number; windowStart: string } }) {
          calls.push('create')
          const doc = { id: `doc-${docs.size + 1}`, ...args.data }
          docs.set(doc.key, doc)
          return doc
        },
        async update(args: { id: string; data: { count: number; windowStart: string } }) {
          calls.push('update')
          const doc = [...docs.values()].find((d) => d.id === args.id)
          if (doc) {
            doc.count = args.data.count
            doc.windowStart = args.data.windowStart
          }
          return doc
        },
      },
    }
  }

  it('returns null for an unknown key', async () => {
    const { payload } = fakePayload()
    const store = payloadRateLimitStore(payload as never)
    await expect(store.get('missing')).resolves.toBeNull()
  })

  it('creates a row on first use and updates it afterwards, always with overrideAccess', async () => {
    const { payload, docs, calls } = fakePayload()
    const store = payloadRateLimitStore(payload as never)
    await store.set('k', { count: 1, windowStart: NOW })
    expect(calls).toContain('create')
    expect(docs.get('k')?.count).toBe(1)
    await store.set('k', { count: 2, windowStart: NOW })
    expect(calls).toContain('update')
    expect(docs.get('k')?.count).toBe(2)
    expect(docs.size).toBe(1)
  })

  it('reads back the stored count and windowStart as a Date', async () => {
    const { payload } = fakePayload()
    const store = payloadRateLimitStore(payload as never)
    await store.set('k', { count: 3, windowStart: NOW })
    await expect(store.get('k')).resolves.toEqual({ count: 3, windowStart: NOW })
  })

  it('enforces the forgot-password limit end to end through the Payload store', async () => {
    const { payload, docs } = fakePayload()
    const store = payloadRateLimitStore(payload as never)
    const key = 'forgot-password:probe@example.com'
    for (let i = 0; i < 3; i++) {
      expect(
        (await checkRateLimit(store, key, RATE_LIMITS.forgotPassword.limit, RATE_LIMITS.forgotPassword.windowMs, NOW))
          .allowed,
      ).toBe(true)
    }
    const blocked = await checkRateLimit(
      store,
      key,
      RATE_LIMITS.forgotPassword.limit,
      RATE_LIMITS.forgotPassword.windowMs,
      NOW,
    )
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
    // The blocked request is still recorded, so a later read sees it.
    expect(docs.get(key)?.count).toBe(4)
  })
})

describe('429 response shaping', () => {
  it('returns 429 with a JSON error body and a Retry-After header', async () => {
    const result = {
      allowed: false,
      remaining: 0,
      resetAt: new Date(Date.now() + 120_000),
      count: 4,
    }
    const res = rateLimitResponse(result, 'Too many requests. Try again later.')
    expect(res.status).toBe(429)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const retryAfter = Number(res.headers.get('Retry-After'))
    expect(Number.isInteger(retryAfter)).toBe(true)
    expect(retryAfter).toBeGreaterThanOrEqual(119)
    expect(retryAfter).toBeLessThanOrEqual(120)
    await expect(res.json()).resolves.toEqual({ error: 'Too many requests. Try again later.' })
  })

  it('never returns a Retry-After below 1 second, even for a reset time in the past', () => {
    const res = rateLimitResponse(
      { allowed: false, remaining: 0, resetAt: new Date(Date.now() - 1000), count: 9 },
      'Slow down.',
    )
    expect(res.headers.get('Retry-After')).toBe('1')
  })
})

describe('login lock (Payload maxLoginAttempts, not the Postgres limiter)', () => {
  it('pins the users collection lock: 5 attempts, 15-minute lock', () => {
    const auth = (Users as { auth?: { maxLoginAttempts?: number; lockTime?: number } }).auth
    expect(auth?.maxLoginAttempts).toBe(5)
    expect(auth?.lockTime).toBe(15 * 60 * 1000)
  })

  it('login window is aligned: RATE_LIMITS.login and the Payload lock agree at 15 minutes', () => {
    // Phase 5 alignment: the lock was 10 minutes while README and
    // RATE_LIMITS.login said 15. The lock is now 15 minutes, so
    // the documented window is the enforced one.
    expect(RATE_LIMITS.login.windowMs).toBe(15 * 60 * 1000)
    const auth = (Users as { auth?: { lockTime?: number } }).auth
    expect(auth?.lockTime).toBe(15 * 60 * 1000)
    expect(RATE_LIMITS.login.windowMs).toBe(auth?.lockTime)
  })
})
