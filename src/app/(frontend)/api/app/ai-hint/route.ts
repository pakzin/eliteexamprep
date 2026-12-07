import { NextResponse, type NextRequest } from 'next/server'
import { canStudentReadQuestion, idOf } from '@/lib/access-rules'
import { aiEnabled, MAX_AI_REQUESTS_PER_DAY, requestAiHint } from '@/lib/ai-gateway'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { z } from 'zod'

const aiHintSchema = z.object({
  questionId: z.string().min(1),
  answer: z.string().max(2000).default(''),
  type: z.enum(['hint', 'explainMistake']),
  clientRequestId: z.string().uuid().optional(),
})

/**
 * POST /api/app/ai-hint — AI hints behind a flag. Returns 404
 * unless AI_API_KEY is set, so the feature is invisible (and the
 * buttons are hidden) without a key. Limited to 20 requests per
 * student per day; tokens and latency are logged to aiRequests.
 */
export async function POST(request: NextRequest) {
  if (!aiEnabled()) {
    return NextResponse.json({ error: 'AI hints are not part of this preview.' }, { status: 404 })
  }
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = aiHintSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { questionId, answer, type } = parsed.data
  const payload = await getPayloadClient()

  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  const today = await payload.find({
    collection: 'aiRequests',
    where: {
      and: [{ student: { equals: user.id } }, { createdAt: { greater_than_equal: startOfDay.toISOString() } }],
    },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  if (today.totalDocs >= MAX_AI_REQUESTS_PER_DAY) {
    return NextResponse.json({ error: 'You have used your 20 AI hints for today. Try again tomorrow.' }, { status: 429 })
  }

  const question: any = await payload
    .findByID({ collection: 'questions', id: questionId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!question || !question.isActive) {
    return NextResponse.json({ error: 'Question not found.' }, { status: 404 })
  }
  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  const grants = await getLiveGrants(payload, user.organizationId)
  const subjectId = idOf(question.subject) ?? idOf(question.topic?.subject)
  if (
    !canStudentReadQuestion(
      { id: user.id, role: 'student', organizationId: user.organizationId, status: user.status },
      { id: String(question.id), subjectId: subjectId ?? '', isActive: question.isActive },
      grants,
      org ? { id: String(org.id), type: org.type, status: org.status } : null,
    )
  ) {
    return NextResponse.json({ error: 'Your organization does not have access to this question.' }, { status: 403 })
  }

  const result = await requestAiHint({
    questionText: question.text,
    studentAnswer: answer,
    correctAnswer: String(question.correctAnswer),
    type,
    deps: {
      onLog: async (entry) => {
        await payload.create({
          collection: 'aiRequests',
          data: { student: user.id, question: questionId, type, tokens: entry.tokens, latencyMs: entry.latencyMs },
          overrideAccess: true,
        } as never)
      },
    },
  })
  if (!result.hint) {
    return NextResponse.json({ error: result.error ?? 'Could not get an AI hint.' }, { status: 502 })
  }
  return NextResponse.json({ hint: result.hint })
}
