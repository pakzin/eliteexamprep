import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { auditContextOption } from '@/lib/audit'
import { getSessionUser } from '@/lib/auth'
import { resolvePlacement, slugifyLearningContent, validateLearningContent } from '@/lib/learning-content'
import { getPayloadClient } from '@/lib/payload'
import { importLearningContentSchema } from '@/lib/validation'

/**
 * POST /api/app/study/import — superAdmin-only JSON import of study
 * content. Validates the versioned document, resolves its placement
 * against the curriculum, and creates a draft (or publishes it when
 * asked). This backs the Import learning content view in the admin
 * panel; the panel is the only authoring surface.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'superAdmin') {
    return NextResponse.json({ error: 'Super admin only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = importLearningContentSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { json, publish, slug } = parsed.data
  const { content, issues } = validateLearningContent(json)
  if (!content) {
    return NextResponse.json({ error: issues.join('; ') }, { status: 422 })
  }
  const payload = await getPayloadClient()

  const subjects: any[] = (
    await payload.find({ collection: 'subjects', limit: 500, depth: 1, overrideAccess: true })
  ).docs
  const lectures: any[] = (
    await payload.find({ collection: 'lectures', limit: 500, depth: 0, overrideAccess: true })
  ).docs
  const placement = resolvePlacement(
    content,
    subjects.map((s) => ({
      id: String(s.id),
      name: s.name,
      qualificationName: typeof s.qualification === 'object' ? s.qualification?.name : null,
    })),
    lectures.map((l) => ({ id: String(l.id), subjectId: idOf(l.subject) ?? '', title: l.title })),
  )
  if (!placement.subjectId || placement.issue) {
    return NextResponse.json({ error: placement.issue ?? 'Could not resolve the document subject.' }, { status: 422 })
  }

  let finalSlug = slug ?? slugifyLearningContent(content.title, content.kind)
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? finalSlug : `${finalSlug}-${attempt + 1}`
    const existing = await payload
      .find({ collection: 'learningContents', where: { slug: { equals: candidate } }, limit: 1, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!existing || existing.totalDocs === 0) {
      finalSlug = candidate
      break
    }
  }

  const created: any = await payload.create({
    collection: 'learningContents',
    data: {
      slug: finalSlug,
      kind: content.kind,
      status: publish ? 'published' : 'draft',
      title: content.title,
      document: content,
    } as never,
    overrideAccess: true,
    ...auditContextOption(user, request.headers),
  })
  return NextResponse.json({
    id: String(created.id),
    slug: created.slug,
    kind: created.kind,
    status: created.status,
    revision: created.revision ?? 0,
  })
}
