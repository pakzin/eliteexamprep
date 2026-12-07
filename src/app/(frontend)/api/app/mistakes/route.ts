import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { computeMistakes } from '@/lib/mistakes'
import { getPayloadClient } from '@/lib/payload'

/**
 * GET /api/app/mistakes?subject=&topic=&resolved=true
 * Every question the student got wrong (latest attempt first),
 * with their answer, the correct answer and the worked solution.
 * An item counts as resolved once it has been answered correctly
 * twice since the latest wrong attempt; resolved items are hidden
 * unless `resolved=true` is passed.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  const url = new URL(request.url)
  const subjectFilter = url.searchParams.get('subject')
  const topicFilter = url.searchParams.get('topic')
  const showResolved = url.searchParams.get('resolved') === 'true'
  const payload = await getPayloadClient()

  const attempts: any[] = (
    await payload.find({
      collection: 'attempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const entries = computeMistakes(
    attempts.map((a) => ({
      questionId: idOf(a.question) ?? '',
      isCorrect: Boolean(a.isCorrect),
      attemptedAt: a.attemptedAt,
      response: a.response,
    })),
  )
  const questionIds = entries.map((e) => e.questionId)
  const questions = new Map<string, any>()
  for (const qid of questionIds) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 2, overrideAccess: true }).catch(() => null)
    if (q) questions.set(qid, q)
  }
  const items = entries
    .filter((e) => {
      const q = questions.get(e.questionId)
      if (!q) return false
      if (subjectFilter && idOf(q.subject) !== subjectFilter && idOf(q.topic?.subject) !== subjectFilter) return false
      if (topicFilter && idOf(q.topic) !== topicFilter) return false
      if (e.resolved && !showResolved) return false
      return true
    })
    .map((e) => {
      const q = questions.get(e.questionId)
      return {
        questionId: e.questionId,
        text: q.text,
        topicName: typeof q.topic === 'object' ? q.topic?.name : null,
        topicId: idOf(q.topic),
        subjectName: typeof q.subject === 'object' ? q.subject?.name : null,
        subjectId: idOf(q.subject),
        latestWrongAt: e.latestWrongAt,
        latestWrongResponse: e.latestWrongResponse,
        correctAnswer: q.correctAnswer,
        workedSolution: q.workedSolution ?? null,
        parts: Array.isArray(q.parts) ? q.parts : [],
        correctAfterWrong: e.correctAfterWrong,
        totalAttempts: e.totalAttempts,
        resolved: e.resolved,
      }
    })
  return NextResponse.json({ items })
}
