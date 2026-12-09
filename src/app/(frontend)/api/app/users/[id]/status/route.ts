import { NextResponse, type NextRequest } from 'next/server'
import { enforceSeatLimit, idOf } from '@/lib/access-rules'
import { auditContextOption } from '@/lib/audit'
import { getSessionUser } from '@/lib/auth'
import { countSeatsUsed, getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { z } from 'zod'

const patchSchema = z.object({ status: z.enum(['active', 'suspended']) })

/**
 * PATCH /api/app/users/:id/status — suspend / reactivate a student (orgAdmin only).
 * Reactivation re-checks the seat limit for the organization's grants.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'orgAdmin' || !user.organizationId) {
    return NextResponse.json({ error: 'Organization admins only.' }, { status: 403 })
  }
  const { id } = await params
  const body = await request.json().catch(() => null)
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'status must be active or suspended.' }, { status: 400 })
  const payload = await getPayloadClient()
  const target: any = await payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true }).catch(() => null)
  if (!target || idOf(target.organization) !== user.organizationId || target.role !== 'student') {
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 })
  }
  if (parsed.data.status === 'active' && target.status !== 'active') {
    const grants = await getLiveGrants(payload, user.organizationId)
    if (grants.length > 0) {
      const limit = Math.min(...grants.map((g) => g.seatLimit))
      const used = await countSeatsUsed(payload, user.organizationId)
      const check = enforceSeatLimit(limit, used, 1)
      if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 409 })
    }
  }
  await payload.update({ collection: 'users', id, data: { status: parsed.data.status }, overrideAccess: true, ...auditContextOption(user, request.headers) })
  return NextResponse.json({ ok: true })
}
