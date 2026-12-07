import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { bookmarkSchema } from '@/lib/validation'

/** GET /api/app/bookmarks — the student's own bookmarked questions (answers stripped). */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'bookmarks',
    where: { user: { equals: user.id } },
    limit: 100,
    depth: 2,
    overrideAccess: true,
  })
  return NextResponse.json({
    docs: res.docs.map((d: any) => {
      const q = d.question
      return {
        id: String(d.id),
        question: q
          ? {
              id: String(q.id),
              slug: q.slug,
              text: q.text,
              answerType: q.answerType,
              difficulty: q.difficulty,
              marks: q.marks,
              topic: q.topic,
            }
          : null,
      }
    }),
  })
}

/** POST /api/app/bookmarks — toggle a bookmark for the student's own account. */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student') return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  const body = await request.json().catch(() => null)
  const parsed = bookmarkSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'questionId is required.' }, { status: 400 })
  const payload = await getPayloadClient()
  const existing = await payload.find({
    collection: 'bookmarks',
    where: { and: [{ user: { equals: user.id } }, { question: { equals: parsed.data.questionId } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs[0]) {
    await payload.delete({ collection: 'bookmarks', id: existing.docs[0].id, overrideAccess: true })
    return NextResponse.json({ bookmarked: false })
  }
  await payload.create({
    collection: 'bookmarks',
    data: { user: user.id, question: parsed.data.questionId },
    overrideAccess: true,
  })
  return NextResponse.json({ bookmarked: true }, { status: 201 })
}
