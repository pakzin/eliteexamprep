import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { enforceSeatsForAccept } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { z } from 'zod'

const acceptSchema = z.object({
  token: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
})

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')

/**
 * POST /api/app/invites/accept — turn a 7-day invite into an account.
 * The plain token is hashed and compared against the stored hash;
 * expired or already-accepted invites are rejected. Students are
 * added to the invite's class.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const parsed = acceptSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { token, email, name, password } = parsed.data
  const payload = await getPayloadClient()

  const invites = await payload.find({
    collection: 'invites',
    where: {
      and: [
        { email: { equals: email.toLowerCase() } },
        { token: { equals: hashToken(token) } },
        { acceptedAt: { exists: false } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const invite: any = invites.docs[0]
  if (!invite) return NextResponse.json({ error: 'Invite not found or already accepted.' }, { status: 404 })
  if (new Date(invite.expiresAt).getTime() < Date.now()) {
    return NextResponse.json({ error: 'This invite has expired. Ask your organization to resend it.' }, { status: 410 })
  }

  // Seats are re-checked at acceptance: they may have filled up
  // between invite creation and acceptance. Only active students
  // count towards the limit.
  if (invite.role === 'student') {
    const seat = await enforceSeatsForAccept(payload, idOf(invite.organization) ?? '', idOf(invite.class))
    if (!seat.allowed) {
      return NextResponse.json(
        { error: seat.reason ?? 'This organization has no free seats left. Contact your teacher.' },
        { status: 409 },
      )
    }
  }

  const existing = await payload.find({
    collection: 'users',
    where: { email: { equals: email.toLowerCase() } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  let userId: string
  if (existing.docs[0]) {
    const updated: any = await payload.update({
      collection: 'users',
      id: existing.docs[0].id,
      data: { name, password, status: 'active', role: invite.role, organization: invite.organization, _verified: true } as never,
      overrideAccess: true,
    })
    userId = String(updated.id)
  } else {
    const created: any = await payload.create({
      collection: 'users',
      data: {
        name,
        email: email.toLowerCase(),
        password,
        role: invite.role,
        organization: invite.organization,
        status: 'active',
        _verified: true,
      } as never,
      overrideAccess: true,
    })
    userId = String(created.id)
  }

  await payload.update({
    collection: 'invites',
    id: invite.id,
    data: { acceptedAt: new Date().toISOString() },
    overrideAccess: true,
  })

  if (invite.role === 'student' && invite.class) {
    const klass: any = await payload.findByID({
      collection: 'classes',
      id: idOf(invite.class) ?? invite.class,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (klass) {
      const students = [...(klass.students ?? []).map((s: unknown) => idOf(s)).filter(Boolean), userId]
      await payload.update({
        collection: 'classes',
        id: klass.id,
        data: { students: [...new Set(students)] },
        overrideAccess: true,
      })
    }
  } else if (invite.role === 'teacher' && invite.class) {
    const klass: any = await payload.findByID({
      collection: 'classes',
      id: idOf(invite.class) ?? invite.class,
      depth: 0,
      overrideAccess: true,
    }).catch(() => null)
    if (klass) {
      const teachers = [...(klass.teachers ?? []).map((t: unknown) => idOf(t)).filter(Boolean), userId]
      await payload.update({
        collection: 'classes',
        id: klass.id,
        data: { teachers: [...new Set(teachers)] },
        overrideAccess: true,
      })
    }
  }

  return NextResponse.json({ ok: true, userId })
}
