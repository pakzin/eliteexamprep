import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { canInviteStudent, canInviteTeacher, enforceSeatLimit, idOf } from '@/lib/access-rules'
import { auditContextOption } from '@/lib/audit'
import { getSessionUser } from '@/lib/auth'
import { emailConfigured, inviteEmail, sendEmail } from '@/lib/email'
import { countSeatsUsed, getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, payloadRateLimitStore, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit'
import { inviteSchema, parseCsvInvites } from '@/lib/validation'

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

/**
 * In local development without Brevo, the caller (organization staff
 * who just created the invite) gets the accept link back so the flow
 * can be tested end to end. Never in production, and never when email
 * is configured — then the link travels by email only.
 */
const devAcceptUrl = (acceptUrl: string): { acceptUrl?: string } =>
  process.env.NODE_ENV !== 'production' && !emailConfigured() ? { acceptUrl } : {}

async function createOneInvite(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  opts: { organizationId: string; email: string; role: 'teacher' | 'student'; classId?: string; orgName: string },
  audit?: { context: Record<string, unknown> },
) {
  const token = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS).toISOString()
  const invite = await payload.create({
    collection: 'invites',
    data: {
      organization: opts.organizationId,
      email: opts.email.toLowerCase(),
      role: opts.role,
      class: opts.classId ?? null,
      token: hashToken(token),
      expiresAt,
    },
    overrideAccess: true,
    ...(audit ?? {}),
  })
  const acceptUrl = `${process.env.APP_URL ?? ''}/accept-invite?token=${token}&email=${encodeURIComponent(opts.email.toLowerCase())}`
  const emailed = await sendEmail({
    to: opts.email,
    ...inviteEmail({ orgName: opts.orgName, acceptUrl, role: opts.role }),
  })
  if (!emailed && !emailConfigured()) {
    // Local development without Brevo: the invite email cannot be
    // sent, so print the link where the developer can use it. In
    // production (Brevo configured) this never happens, and the
    // plain token is never returned by the API.
    console.log(`[dev] Invite link for ${opts.email} (${opts.role}, ${opts.orgName}): ${acceptUrl}`)
  }
  return { invite, emailed, acceptUrl }
}

/**
 * POST /api/app/invites — create invites (single, CSV batch, resend, or revoke).
 * Enforces, on the server: the independent-teacher rule, staff-only
 * inviting, and the per-grant seat limit for students.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || (user.role !== 'orgAdmin' && user.role !== 'teacher') || !user.organizationId) {
    return NextResponse.json({ error: 'Organization staff only.' }, { status: 403 })
  }
  const payload = await getPayloadClient()
  const org: any = await payload.findByID({
    collection: 'organizations',
    id: user.organizationId,
    depth: 0,
    overrideAccess: true,
  })
  if (!org) return NextResponse.json({ error: 'Organization not found.' }, { status: 404 })

  // Rate limit: 100 invite creations per hour per organization.
  const inviteLimit = await checkRateLimit(
    payloadRateLimitStore(payload as never),
    `invite:${user.organizationId}`,
    RATE_LIMITS.inviteCreate.limit,
    RATE_LIMITS.inviteCreate.windowMs,
  )
  if (!inviteLimit.allowed) {
    return rateLimitResponse(inviteLimit, 'Too many invites created. Try again later.')
  }

  const body = await request.json().catch(() => null)

  // Resend an existing invite with a fresh 7-day token.
  if (body?.resendInviteId) {
    const existing: any = await payload.findByID({
      collection: 'invites',
      id: String(body.resendInviteId),
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (!existing || idOf(existing.organization) !== user.organizationId) {
      return NextResponse.json({ error: 'Invite not found.' }, { status: 404 })
    }
    if (existing.acceptedAt) return NextResponse.json({ error: 'Invite already accepted.' }, { status: 400 })
    const token = crypto.randomBytes(32).toString('hex')
    await payload.update({
      collection: 'invites',
      id: existing.id,
      data: { token: hashToken(token), expiresAt: new Date(Date.now() + SEVEN_DAYS_MS).toISOString() },
      overrideAccess: true,
      ...auditContextOption(user, request.headers),
    })
    const acceptUrl = `${process.env.APP_URL ?? ''}/accept-invite?token=${token}&email=${encodeURIComponent(existing.email)}`
    const emailed = await sendEmail({ to: existing.email, ...inviteEmail({ orgName: org.name, acceptUrl, role: existing.role }) })
    if (!emailed) console.log(`[dev] Resent invite link for ${existing.email}: ${acceptUrl}`)
    return NextResponse.json({ ok: true, emailSent: emailed, ...devAcceptUrl(acceptUrl) })
  }

  // Revoke an existing unaccepted invite. Deleting through the Local
  // API fires the Invites afterDelete hook, which writes the
  // `invite.revoked` audit row.
  if (body?.revokeInviteId) {
    const existing: any = await payload.findByID({
      collection: 'invites',
      id: String(body.revokeInviteId),
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (!existing || idOf(existing.organization) !== user.organizationId) {
      return NextResponse.json({ error: 'Invite not found.' }, { status: 404 })
    }
    if (existing.acceptedAt) return NextResponse.json({ error: 'Invite already accepted.' }, { status: 400 })
    await payload.delete({ collection: 'invites', id: existing.id, overrideAccess: true, ...auditContextOption(user, request.headers) })
    return NextResponse.json({ ok: true })
  }

  // CSV batch: { csv: "name,email,class\n..." } — students only.
  // CSV uploads have their own stricter limit: 5 per hour per org.
  if (typeof body?.csv === 'string') {
    const csvLimit = await checkRateLimit(
      payloadRateLimitStore(payload as never),
      `csv-invite:${user.organizationId}`,
      RATE_LIMITS.csvInviteUpload.limit,
      RATE_LIMITS.csvInviteUpload.windowMs,
    )
    if (!csvLimit.allowed) {
      return rateLimitResponse(csvLimit, 'Too many CSV invite uploads. Try again later.')
    }
    const check = canInviteStudent({ id: user.id, role: user.role, organizationId: user.organizationId }, org)
    if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 403 })
    const { rows, errors } = parseCsvInvites(body.csv)
    const classes: any[] = (
      await payload.find({ collection: 'classes', where: { organization: { equals: user.organizationId } }, limit: 200, depth: 0, overrideAccess: true })
    ).docs
    const results: { email: string; ok: boolean; error?: string; acceptUrl?: string }[] = []
    for (const row of rows) {
      const klass = classes.find((c: any) => c.name.toLowerCase() === row.className.toLowerCase())
      if (!klass) {
        results.push({ email: row.email, ok: false, error: `No class named "${row.className}".` })
        continue
      }
      const seat = await seatCheck(payload, user.organizationId, klass)
      if (!seat.allowed) {
        results.push({ email: row.email, ok: false, error: seat.reason })
        continue
      }
      try {
        const created = await createOneInvite(payload, { organizationId: user.organizationId, email: row.email, role: 'student', classId: String(klass.id), orgName: org.name }, auditContextOption(user, request.headers))
        results.push({ email: row.email, ok: true, ...devAcceptUrl(created.acceptUrl) })
      } catch (e) {
        results.push({ email: row.email, ok: false, error: e instanceof Error ? e.message : 'Failed to create invite.' })
      }
    }
    return NextResponse.json({ results, errors })
  }

  // Single invite.
  const parsed = inviteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { email, role, classId } = parsed.data
  if (role === 'orgAdmin') {
    // Organization admins are invited only by a super admin (the
    // create-organization wizard); staff invites carry teacher/student.
    return NextResponse.json({ error: 'Only a super admin can invite an organization admin.' }, { status: 403 })
  }
  if (role === 'teacher') {
    const check = canInviteTeacher({ id: user.id, role: user.role, organizationId: user.organizationId }, org)
    if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 403 })
  } else {
    const check = canInviteStudent({ id: user.id, role: user.role, organizationId: user.organizationId }, org)
    if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 403 })
    let klass: any = null
    if (classId) {
      klass = await payload.findByID({ collection: 'classes', id: classId, depth: 1, overrideAccess: true }).catch(() => null)
      if (!klass || idOf(klass.organization) !== user.organizationId) {
        return NextResponse.json({ error: 'Class not found.' }, { status: 404 })
      }
    }
    const seat = await seatCheck(payload, user.organizationId, klass)
    if (!seat.allowed) return NextResponse.json({ error: seat.reason }, { status: 409 })
  }
  const { invite, emailed, acceptUrl } = await createOneInvite(payload, {
    organizationId: user.organizationId,
    email,
    role,
    classId,
    orgName: org.name,
  }, auditContextOption(user, request.headers))
  return NextResponse.json({ ok: true, inviteId: String(invite.id), emailSent: emailed, ...devAcceptUrl(acceptUrl) }, { status: 201 })
}

async function seatCheck(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  organizationId: string,
  klass: any,
): Promise<{ allowed: boolean; reason?: string }> {
  // Seat limit is per exam-access grant. The class's linked grant is
  // authoritative; without one, use the organization's smallest live
  // grant limit as the binding constraint.
  let seatLimit: number | null = null
  const grantId = idOf(klass?.examAccess) ?? idOf(klass?.examAccess?.id)
  if (grantId) {
    const grant: any = await payload.findByID({ collection: 'examAccess', id: grantId, depth: 0, overrideAccess: true }).catch(() => null)
    if (grant) seatLimit = grant.seatLimit
  } else {
    const grants = await getLiveGrants(payload, organizationId)
    if (grants.length > 0) seatLimit = Math.min(...grants.map((g) => g.seatLimit))
  }
  if (seatLimit === null) return { allowed: true }
  const used = await countSeatsUsed(payload, organizationId)
  return enforceSeatLimit(seatLimit, used, 1)
}

/** GET /api/app/invites — pending invites for the caller's organization. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || (user.role !== 'orgAdmin' && user.role !== 'teacher') || !user.organizationId) {
    return NextResponse.json({ error: 'Organization staff only.' }, { status: 403 })
  }
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'invites',
    where: { organization: { equals: user.organizationId } },
    sort: '-createdAt',
    limit: 100,
    depth: 1,
    overrideAccess: true,
  })
  return NextResponse.json({
    docs: res.docs.map((d: any) => ({
      id: String(d.id),
      email: d.email,
      role: d.role,
      className: typeof d.class === 'object' ? d.class?.name : null,
      expiresAt: d.expiresAt,
      acceptedAt: d.acceptedAt,
    })),
  })
}
