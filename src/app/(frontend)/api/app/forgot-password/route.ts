import { NextResponse, type NextRequest } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, payloadRateLimitStore, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit'
import { forgotPasswordSchema } from '@/lib/validation'

/**
 * POST /api/app/forgot-password — rate-limited wrapper around
 * Payload's forgot-password flow (3 per hour per email). Always
 * returns success unless rate-limited, so account existence is
 * not leaked. Login itself is throttled by Payload's own
 * maxLoginAttempts/lockTime on the users collection (5 attempts,
 * 10-minute lock); the login preset in src/lib/rate-limit.ts is
 * the documented limit for a future custom login route.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const parsed = forgotPasswordSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const email = parsed.data.email.toLowerCase()
  const payload = await getPayloadClient()
  const limit = await checkRateLimit(
    payloadRateLimitStore(payload as never),
    `forgot-password:${email}`,
    RATE_LIMITS.forgotPassword.limit,
    RATE_LIMITS.forgotPassword.windowMs,
  )
  if (!limit.allowed) {
    return rateLimitResponse(limit, 'Too many password-reset requests for this email. Try again later.')
  }
  try {
    await (payload as any).forgotPassword({ collection: 'users', data: { email } })
  } catch {
    // Deliberately silent: do not reveal whether the account exists.
  }
  return NextResponse.json({ ok: true })
}
