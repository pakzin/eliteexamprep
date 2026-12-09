import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { auditContextOption } from '@/lib/audit'
import { getSessionUser } from '@/lib/auth'
import { emailConfigured, inviteEmail, sendEmail } from '@/lib/email'
import { normalizeSlug } from '@/lib/import-mapper'
import { getPayloadClient } from '@/lib/payload'
import { z } from 'zod'

/**
 * POST /api/app/admin/organizations — superAdmin-only organization +
 * grant creation, plus the first orgAdmin invite. The invite uses
 * the `orgAdmin` role on the invites collection; acceptance sets the
 * new account's role from the invite (see the accept route), so the
 * orgAdmin sets their own password from the emailed link. The grant
 * creation fires the existing `grant.created` audit hook, and the
 * organization creation fires the `organization.created` hook.
 */
const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
// Same dev-only pattern as the invites route: the accept link is
// returned only outside production when no email provider is
// configured, so automated checks can complete the invite flow.
const devAcceptUrl = (acceptUrl: string): { acceptUrl?: string } =>
  process.env.NODE_ENV !== 'production' && !emailConfigured() ? { acceptUrl } : {}

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates must be YYYY-MM-DD.')

const createOrganizationSchema = z
  .object({
    name: z.string().min(1, 'Organization name is required.').max(100),
    type: z.enum(['institute', 'independentTeacher']),
    contactEmail: z.string().email('Enter a valid contact email address.'),
    notes: z.string().max(2000).optional(),
    orgAdminEmail: z.string().email('Enter a valid email address for the first orgAdmin.'),
    grant: z
      .object({
        qualificationId: z.string().min(1, 'Choose a qualification.'),
        boardId: z.string().min(1, 'Choose a board.'),
        subjectId: z.string().min(1, 'Choose a subject.'),
        seatLimit: z.number().int().min(1, 'Seat limit must be at least 1.').max(10000),
        startDate: dateString,
        endDate: dateString,
      })
      .nullable()
      .optional(),
  })
  .refine(
    (v) => !v.grant || new Date(v.grant.endDate) >= new Date(v.grant.startDate),
    { message: 'End date must be on or after the start date.', path: ['grant', 'endDate'] },
  )

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>

/** POST /api/app/admin/organizations — superAdmin-only organization + grant creation. */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'superAdmin') {
    return NextResponse.json({ error: 'Super admins only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = createOrganizationSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { name, type, contactEmail, notes, orgAdminEmail, grant } = parsed.data
  const payload = await getPayloadClient()

  const slug = normalizeSlug(name)
  if (!slug) return NextResponse.json({ error: 'Organization name must contain letters or numbers.' }, { status: 400 })
  const slugClash: any = await payload.find({
    collection: 'organizations',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (slugClash.docs.length > 0) {
    return NextResponse.json({ error: `An organization with the URL identifier "${slug}" already exists.` }, { status: 409 })
  }
  const existingUser: any = await payload.find({
    collection: 'users',
    where: { email: { equals: orgAdminEmail.toLowerCase() } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existingUser.docs.length > 0) {
    return NextResponse.json(
      { error: 'An account with the orgAdmin email address already exists. Use a different email.' },
      { status: 400 },
    )
  }

  // Validate the grant's curriculum chain before creating anything.
  let grantRefs: { qualification: any; board: any; subject: any } | null = null
  if (grant) {
    const [qualification, board, subject] = await Promise.all([
      payload.findByID({ collection: 'qualifications', id: grant.qualificationId, depth: 0, overrideAccess: true }).catch(() => null),
      payload.findByID({ collection: 'boards', id: grant.boardId, depth: 0, overrideAccess: true }).catch(() => null),
      payload.findByID({ collection: 'subjects', id: grant.subjectId, depth: 0, overrideAccess: true }).catch(() => null),
    ])
    if (!qualification || !board || !subject) {
      return NextResponse.json({ error: 'The chosen qualification, board or subject could not be found.' }, { status: 400 })
    }
    const idOf = (v: unknown): string | null =>
      v == null ? null : String(typeof v === 'object' ? (v as { id?: unknown }).id ?? v : v)
    if (idOf((board as any).qualification) !== grant.qualificationId) {
      return NextResponse.json({ error: 'The chosen board does not belong to the chosen qualification.' }, { status: 400 })
    }
    if (idOf((subject as any).qualification) !== grant.qualificationId) {
      return NextResponse.json({ error: 'The chosen subject does not belong to the chosen qualification.' }, { status: 400 })
    }
    const subjectBoard = idOf((subject as any).board)
    if (subjectBoard && subjectBoard !== grant.boardId) {
      return NextResponse.json({ error: 'The chosen subject does not belong to the chosen board.' }, { status: 400 })
    }
    grantRefs = { qualification, board, subject }
  }

  const org: any = await payload.create({
    collection: 'organizations',
    data: {
      name,
      slug,
      type,
      contactEmail: contactEmail.toLowerCase(),
      status: 'active',
      notes: notes ?? null,
    },
    overrideAccess: true,
    ...auditContextOption(user, request.headers),
  })

  let createdGrant: any = null
  if (grant && grantRefs) {
    // Fires the ExamAccess afterChange hook → `grant.created` audit row.
    createdGrant = await payload.create({
      collection: 'examAccess',
      data: {
        organization: String(org.id),
        qualification: grant.qualificationId,
        board: grant.boardId,
        subject: grant.subjectId,
        seatLimit: grant.seatLimit,
        startDate: grant.startDate,
        endDate: grant.endDate,
        isActive: true,
      },
      overrideAccess: true,
      ...auditContextOption(user, request.headers),
    })
  }

  // First orgAdmin invite: same token/email pattern as the invites
  // route (firing the `invite.sent` audit hook on create). The
  // orgAdmin sets their password by accepting the link.
  const token = crypto.randomBytes(32).toString('hex')
  await payload.create({
    collection: 'invites',
    data: {
      organization: String(org.id),
      email: orgAdminEmail.toLowerCase(),
      role: 'orgAdmin',
      token: hashToken(token),
      expiresAt: new Date(Date.now() + SEVEN_DAYS_MS).toISOString(),
    },
    overrideAccess: true,
    ...auditContextOption(user, request.headers),
  })
  const acceptUrl = `${process.env.APP_URL ?? ''}/accept-invite?token=${token}&email=${encodeURIComponent(orgAdminEmail.toLowerCase())}`
  const emailed = await sendEmail({
    to: orgAdminEmail,
    ...inviteEmail({ orgName: name, acceptUrl, role: 'organization admin' }),
  })
  if (!emailed && !emailConfigured()) {
    console.log(`[dev] Invite link for ${orgAdminEmail} (orgAdmin, ${name}): ${acceptUrl}`)
  }

  return NextResponse.json(
    {
      ok: true,
      organization: {
        id: String(org.id),
        name: org.name,
        slug: org.slug,
        type: org.type,
        contactEmail: org.contactEmail,
      },
      grant: createdGrant
        ? {
            id: String(createdGrant.id),
            subjectId: grant?.subjectId,
            seatLimit: createdGrant.seatLimit,
            startDate: createdGrant.startDate,
            endDate: createdGrant.endDate,
          }
        : null,
      orgAdmin: {
        email: orgAdminEmail.toLowerCase(),
        inviteCreated: true,
        emailSent: emailed,
        reason: '',
        ...devAcceptUrl(acceptUrl),
      },
    },
    { status: 201 },
  )
}
