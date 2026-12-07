import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { checkRevision } from '@/lib/learning-content'
import { getPayloadClient } from '@/lib/payload'
import { assertStudentMayUseContent } from '@/lib/study'
import { completeStudySchema } from '@/lib/validation'

/**
 * POST /api/app/study/complete — mark a lecture or notes item complete.
 * Server-enforced: published + grant-scoped, revision-guarded, and
 * idempotent per (student, content) — re-completing updates the
 * revision instead of duplicating history.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student') {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  if (user.status !== 'active' || !user.organizationId) {
    return NextResponse.json({ error: 'Your account is not active.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = completeStudySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { contentId, revision } = parsed.data
  const payload = await getPayloadClient()

  const gate = await assertStudentMayUseContent(payload, user, contentId)
  if ('status' in gate) return NextResponse.json({ error: gate.error }, { status: gate.status })
  const doc = gate.doc
  if (doc.kind !== 'lecture' && doc.kind !== 'notes') {
    return NextResponse.json({ error: 'Only lectures and notes can be marked complete.' }, { status: 422 })
  }
  const revisionCheck = checkRevision(doc.revision ?? 0, revision)
  if (!revisionCheck.ok) return NextResponse.json({ error: revisionCheck.error }, { status: 409 })

  const existing: any[] = (
    await payload.find({
      collection: 'completions',
      where: { and: [{ user: { equals: user.id } }, { content: { equals: contentId } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const now = new Date().toISOString()
  if (existing.length > 0) {
    await payload.update({
      collection: 'completions',
      id: existing[0].id,
      data: { revision: doc.revision ?? 0, completedAt: now },
      overrideAccess: true,
    })
  } else {
    await payload.create({
      collection: 'completions',
      data: { user: user.id, content: contentId, revision: doc.revision ?? 0, completedAt: now },
      overrideAccess: true,
    })
  }
  void idOf
  return NextResponse.json({ ok: true, contentId, revision: doc.revision ?? 0 })
}
