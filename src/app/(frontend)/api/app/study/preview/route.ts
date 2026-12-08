import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { projectContentForStudent, validateLearningContent } from '@/lib/learning-content'
import { getPayloadClient } from '@/lib/payload'

/**
 * GET /api/app/study/preview?id=<learningContent id> — "Preview as
 * student" for super admins only.
 *
 * Draft (and in-review, once that status exists) study content is
 * invisible to students: `loadStudyResources` only loads published
 * items and the collection read rule requires `published`. A super
 * admin cannot open the student app at all (`/app` redirects
 * superAdmins to `/admin`), so this endpoint returns the exact
 * student-facing projection of one item for preview inside the
 * admin panel.
 *
 * The response is ALWAYS the student projection
 * (`projectContentForStudent`): quiz `answerIndex`/`explanation`
 * keys never leave the server through this route, even for the
 * super admin. Answer keys remain visible in the admin panel's
 * document editor itself. Preview is read-only: nothing here
 * records a completion or a quiz attempt, and no student account
 * is involved. Non-superAdmin callers get 403 without any content.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (user.role !== 'superAdmin') {
    return NextResponse.json({ error: 'Preview is for super admins only.' }, { status: 403 })
  }

  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'A content id is required.' }, { status: 400 })

  const payload = await getPayloadClient()
  const doc: any = await payload
    .findByID({ collection: 'learningContents', id, depth: 2, overrideAccess: true })
    .catch(() => null)
  if (!doc) return NextResponse.json({ error: 'Content not found.' }, { status: 404 })

  const { content, issues } = validateLearningContent(doc.document ?? doc.publishedSnapshot)
  if (!content) {
    return NextResponse.json(
      { error: `This item cannot be previewed: ${issues.join('; ')}` },
      { status: 422 },
    )
  }

  return NextResponse.json({
    id: String(doc.id),
    slug: doc.slug,
    kind: doc.kind,
    status: doc.status,
    title: doc.title,
    subject: typeof doc.subject === 'object' ? (doc.subject?.name ?? null) : null,
    lecture: typeof doc.lecture === 'object' ? (doc.lecture?.title ?? null) : null,
    topic: typeof doc.topic === 'object' ? (doc.topic?.name ?? null) : null,
    year: typeof doc.year === 'number' ? doc.year : null,
    revision: doc.revision ?? 0,
    publishedAt: doc.publishedAt ?? null,
    studentProjection: true,
    answerKeysHidden: true,
    content: projectContentForStudent(content),
  })
}
