/**
 * Rate limiting backed by a Postgres table (the `rateLimits`
 * collection), so limits hold across serverless instances. No new
 * paid service. Windows are fixed: a key's window starts at the
 * first request in the window and counts until windowMs elapses.
 *
 * The pure window math is unit-tested; `checkRateLimit` takes a
 * narrow store interface so tests can use a fake instead of Payload.
 */

export interface RateLimitWindow {
  count: number
  windowStart: Date
}

export interface RateLimitStore {
  get(key: string): Promise<RateLimitWindow | null>
  set(key: string, window: RateLimitWindow): Promise<void>
}

export interface RateLimitResult {
  allowed: boolean
  /** Requests remaining in the current window (0 when blocked). */
  remaining: number
  /** When the current window ends. */
  resetAt: Date
  count: number
}

export function windowStartFor(now: Date, windowMs: number): Date {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs)
}

export async function checkRateLimit(
  store: RateLimitStore,
  key: string,
  limit: number,
  windowMs: number,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const windowStart = windowStartFor(now, windowMs)
  const resetAt = new Date(windowStart.getTime() + windowMs)
  const existing = await store.get(key)
  if (!existing || new Date(existing.windowStart).getTime() !== windowStart.getTime()) {
    await store.set(key, { count: 1, windowStart })
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt, count: 1 }
  }
  const count = existing.count + 1
  await store.set(key, { count, windowStart })
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt, count }
}

/** Preset limits from the brief. */
export const RATE_LIMITS = {
  answerSubmit: { limit: 60, windowMs: 60 * 1000 },
  inviteCreate: { limit: 100, windowMs: 60 * 60 * 1000 },
  csvInviteUpload: { limit: 5, windowMs: 60 * 60 * 1000 },
  forgotPassword: { limit: 3, windowMs: 60 * 60 * 1000 },
  login: { limit: 5, windowMs: 15 * 60 * 1000 },
} as const

/** Payload-backed store over the `rateLimits` collection. */
export function payloadRateLimitStore(payload: {
  find: (args: unknown) => Promise<{ docs: unknown[] }>
  create: (args: unknown) => Promise<unknown>
  update: (args: unknown) => Promise<unknown>
}): RateLimitStore {
  return {
    async get(key: string) {
      const res = await payload.find({
        collection: 'rateLimits',
        where: { key: { equals: key } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      } as never)
      const doc = res.docs[0] as { count?: number; windowStart?: string } | undefined
      if (!doc) return null
      return { count: doc.count ?? 0, windowStart: new Date(doc.windowStart ?? 0) }
    },
    async set(key: string, window: RateLimitWindow) {
      const res = await payload.find({
        collection: 'rateLimits',
        where: { key: { equals: key } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      } as never)
      const doc = res.docs[0] as { id?: unknown } | undefined
      if (doc) {
        await payload.update({
          collection: 'rateLimits',
          id: doc.id,
          data: { count: window.count, windowStart: window.windowStart.toISOString() },
          overrideAccess: true,
        } as never)
      } else {
        await payload.create({
          collection: 'rateLimits',
          data: { key, count: window.count, windowStart: window.windowStart.toISOString() },
          overrideAccess: true,
        } as never)
      }
    },
  }
}

export function rateLimitResponse(result: RateLimitResult, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'Retry-After': String(Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000))),
    },
  })
}
