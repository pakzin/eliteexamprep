import { NextResponse, type NextRequest } from 'next/server'

import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { teacherNotesSchema } from '@/lib/validation'

const notesSchema = teacherNotesSchema

/**
 * PATCH /api/app/students/:id/notes — save private teacher notes.
 * Server-side only. The actor must be an orgAdmin of the student's
 * organisation, or a teacher assigned to one of the student's
 * classes. Students (and out-of-scope staff) get a 404/403 and the
 * notes are never exposed to students: this route is staff-only and
 * the profile page itself is unreachable by students.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser(request.headers)
  if (!user || (user.role !== 'orgAdmin' && user.role !== 'teacher') || !user.organizationId) {
    return NextResponse.json({ error: 'Staff only.' }, { status: 403 })
  }
  const { id } = await params
  const body = await request.json().catch(() => null)
  const parsed = notesSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Notes must be 4000 characters or fewer.' }, { status: 400 })
  }

  const payload = await getPayloadClient()
  const target: any = await payload
    .findByID({ collection: 'users', id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!target || target.role !== 'student' || idOf(target.organization) !== user.organizationId) {
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 })
  }

  if (user.role === 'teacher') {
    const shared: any[] = (
      await payload.find({
        collection: 'classes',
        where: {
          and: [{ teachers: { contains: user.id } }, { students: { contains: target.id } }],
        },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    if (shared.length === 0) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 })
    }
  }

  await payload.update({
    collection: 'users',
    id,
    data: { teacherNotes: parsed.data.teacherNotes },
    overrideAccess: true,
  })
  return NextResponse.json({ ok: true })
}
