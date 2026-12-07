import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadStudyResources } from '@/lib/study'
import { studyFilterSchema } from '@/lib/validation'

/**
 * GET /api/app/study — study library, server-enforced.
 * Students receive published, grant-scoped resources with quiz answer
 * keys stripped; staff receive the same published set with full
 * snapshots. Includes the student's completions and quiz attempts.
 * The super admin panel is separate: superAdmins do not use this route.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (user.role === 'superAdmin') {
    return NextResponse.json({ error: 'Use the admin panel to manage study content.' }, { status: 403 })
  }
  if (user.status === 'suspended') return NextResponse.json({ error: 'Your account is suspended.' }, { status: 403 })
  if (!user.organizationId) return NextResponse.json({ error: 'No organization.' }, { status: 403 })

  const params = Object.fromEntries(new URL(request.url).searchParams.entries())
  const parsed = studyFilterSchema.safeParse(params)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const payload = await getPayloadClient()
  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!org || org.status !== 'active') {
    return NextResponse.json({ error: 'Organization access is suspended.' }, { status: 403 })
  }

  const { resources, subjects, lectures } = await loadStudyResources(payload, user, parsed.data)

  let completed: Record<string, number> = {}
  let attempts: unknown[] = []
  if (user.role === 'student') {
    const completions: any[] = (
      await payload.find({ collection: 'completions', where: { user: { equals: user.id } }, limit: 500, depth: 0, overrideAccess: true })
    ).docs
    completed = Object.fromEntries(completions.map((c) => [idOf(c.content), c.revision]))
    attempts = (
      await payload.find({
        collection: 'quizAttempts',
        where: { user: { equals: user.id } },
        sort: '-attemptedAt',
        limit: 100,
        depth: 1,
        overrideAccess: true,
      })
    ).docs.map((a: any) => ({
      id: String(a.id),
      contentId: idOf(a.content),
      title: a.title,
      subject: a.subject,
      score: a.score,
      total: a.total,
      revision: a.revision,
      at: a.attemptedAt,
    }))
  }

  return NextResponse.json({ resources, subjects, lectures, completed, attempts })
}
