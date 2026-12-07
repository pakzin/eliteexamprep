import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { masterySnapshot, parseSessionAnswers } from '@/lib/sessions'
import { z } from 'zod'

const expireSchema = z.object({ sessionId: z.string().min(1) })

/**
 * POST /api/app/sessions/expire — the browser timer calls this when
 * a timed session runs out. Remaining questions are marked
 * unanswered and the session completes; the server-side timer in
 * the answer route is the authoritative enforcement.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = expireSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'sessionId is required.' }, { status: 400 })
  }
  const payload = await getPayloadClient()
  const session: any = await payload
    .findByID({ collection: 'practiceSessions', id: parsed.data.sessionId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!session || idOf(session.student) !== user.id) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 })
  }
  if (session.status !== 'active') return NextResponse.json({ done: true })

  const questionIds: string[] = Array.isArray(session.questionIds) ? session.questionIds : []
  const answers = parseSessionAnswers(session.answers)
  const currentIndex: number = session.currentIndex ?? 0
  for (const qid of questionIds.slice(currentIndex)) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 0, overrideAccess: true }).catch(() => null)
    if (!q) continue
    const maxMarks =
      Array.isArray(q.parts) && q.parts.length > 0
        ? q.parts.reduce((n: number, p: any) => n + (p.marks ?? 1), 0)
        : (q.marks ?? 1)
    answers.push({ questionId: String(q.id), response: '', isCorrect: false, marksAwarded: 0, maxMarks })
  }
  const performances: any[] = (
    await payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: user.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  await payload.update({
    collection: 'practiceSessions',
    id: session.id,
    data: {
      answers,
      currentIndex: questionIds.length,
      status: 'completed',
      completedAt: new Date().toISOString(),
      masteryAfter: masterySnapshot(performances),
    },
    overrideAccess: true,
  } as never)
  return NextResponse.json({ done: true, expired: true })
}
