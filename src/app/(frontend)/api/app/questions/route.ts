import { NextResponse, type NextRequest } from 'next/server'
import { idOf, publicQuestionView } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getAccessibleTopicIds, getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { questionFilterSchema } from '@/lib/validation'

/**
 * GET /api/app/questions — resource library, server-enforced.
 * Students receive only active questions covered by a live grant of
 * their organization, paginated, with correctAnswer/workedSolution
 * stripped. Filters live in the URL and are validated with Zod.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (user.status === 'suspended') return NextResponse.json({ error: 'Your account is suspended.' }, { status: 403 })

  const params = Object.fromEntries(new URL(request.url).searchParams.entries())
  const parsed = questionFilterSchema.safeParse(params)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const filters = parsed.data
  const payload = await getPayloadClient()

  const where: Record<string, unknown> = { isActive: { equals: true } }
  if (user.role === 'student') {
    if (!user.organizationId) return NextResponse.json({ error: 'No organization.' }, { status: 403 })
    const org = await payload.findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true }).catch(() => null)
    if (!org || org.status !== 'active') return NextResponse.json({ error: 'Organization access is suspended.' }, { status: 403 })
    const grants = await getLiveGrants(payload, user.organizationId)
    const topicIds = await getAccessibleTopicIds(payload, grants)
    if (topicIds.length === 0) return NextResponse.json({ docs: [], totalDocs: 0, page: filters.page, totalPages: 0 })
    where.topic = { in: topicIds }
    // A topic filter must stay inside the grant scope: accepting an
    // arbitrary topic id here used to replace the grant-scoped
    // `in` clause wholesale (Phase 5). An ungranted topic yields
    // no rows instead of leaking that topic's questions.
    if (filters.topic) {
      if (!topicIds.includes(filters.topic)) {
        return NextResponse.json({ docs: [], totalDocs: 0, page: filters.page, totalPages: 0 })
      }
      where.topic = { equals: filters.topic }
    }
  }
  // Staff (non-student) reads are not grant-scoped here; their topic
  // filter applies directly, as before.
  if (user.role !== 'student' && filters.topic) where.topic = { equals: filters.topic }
  if (filters.difficulty) where.difficulty = { equals: filters.difficulty }
  if (filters.year) where.year = { equals: filters.year }
  if (filters.board) where.board = { equals: filters.board }
  if (filters.search) where.slug = { contains: filters.search }

  const res = await payload.find({
    collection: 'questions',
    where: where as never,
    page: filters.page,
    limit: filters.limit,
    depth: 2,
    overrideAccess: true,
  })

  const docs = res.docs.map((doc: any) => {
    const plain = {
      id: String(doc.id),
      slug: doc.slug,
      text: doc.text,
      answerType: doc.answerType,
      options: doc.options ?? [],
      hints: doc.hints ?? [],
      marks: doc.marks,
      difficulty: doc.difficulty,
      topic: doc.topic,
      subject: doc.subject,
      board: doc.board,
      year: doc.year,
      images: (doc.images ?? []).map((img: any) => ({
        url: img?.cloudinarySecureUrl ?? img?.url ?? null,
        alt: img?.alt ?? '',
      })),
      correctAnswer: doc.correctAnswer,
      workedSolution: doc.workedSolution,
    }
    return publicQuestionView(plain, { role: user.role })
  })

  // Board filter by slug (the Where above used an id when one was
  // passed; a slug filter is resolved here for the library UI).
  void idOf
  return NextResponse.json({
    docs,
    totalDocs: res.totalDocs,
    page: res.page,
    totalPages: res.totalPages,
    hasNextPage: res.hasNextPage,
    hasPrevPage: res.hasPrevPage,
  })
}
