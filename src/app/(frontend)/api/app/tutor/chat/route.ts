import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { idOf } from '@/lib/access-rules'
import { aiEnabled, MAX_AI_REQUESTS_PER_DAY, requestAiHint } from '@/lib/ai-gateway'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { tutorChatFraming, type TutorChatContextKind } from '@/lib/tutor'

const tutorChatSchema = z.object({
  message: z.string().trim().min(1, 'Write a question for the tutor.').max(2000),
  context: z
    .object({
      kind: z.enum(['quiz', 'lecture', 'notes', 'general']).default('general'),
      topicId: z.string().min(1).optional(),
    })
    .optional(),
})

/**
 * POST /api/app/tutor/chat — the AI Tutor chat, student-only.
 *
 * Returns 503 while no AI_API_KEY is configured, so the chat UI can
 * say plainly that the tutor is not switched on yet. With a key,
 * the request goes through the existing AI gateway (requestAiHint)
 * with the context rule from TUTOR_REQUIREMENTS.md §6 baked into
 * the framing: quiz context gets hints only, never answers.
 *
 * This route never loads question data — no correct answers, keys,
 * or worked solutions ever reach it, so none can leak into a
 * prompt. Context is labels only (granted subject/topic names).
 * The daily per-student limit mirrors /api/app/ai-hint. Token /
 * latency logging to aiRequests is skipped here because that
 * collection requires a linked question and general chat has none;
 * that is a known gap, logged in ITERATION_LOG.md.
 */
export async function POST(request: NextRequest) {
  if (!aiEnabled()) {
    return NextResponse.json(
      {
        error: 'The AI tutor is not switched on for your institute yet. Your tutor guidance below still works — it is built from your own practice data.',
        configured: false,
      },
      { status: 503 },
    )
  }
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = tutorChatSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { message, context } = parsed.data
  const kind: TutorChatContextKind = context?.kind ?? 'general'

  const payload = await getPayloadClient()
  const grants = await getLiveGrants(payload, user.organizationId)
  if (grants.length === 0) {
    return NextResponse.json({ error: 'Your exam access has ended.' }, { status: 403 })
  }

  // Grant scoping: a named topic must belong to a granted subject.
  let topicName: string | undefined
  if (context?.topicId) {
    const topic: any = await payload
      .findByID({ collection: 'topics', id: context.topicId, depth: 0, overrideAccess: true })
      .catch(() => null)
    const subjectId = idOf(topic?.subject)
    if (!topic || !subjectId || !grants.some((g) => g.subjectId === subjectId)) {
      return NextResponse.json({ error: 'That topic is not part of your exams.' }, { status: 403 })
    }
    topicName = topic.name
  }
  const subjectNames = [...new Set(grants.map((g) => g.subjectName).filter(Boolean))]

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
    return NextResponse.json({ error: 'You have used your 20 AI tutor messages for today. Try again tomorrow.' }, { status: 429 })
  }

  const framing = tutorChatFraming(kind, topicName)
  const result = await requestAiHint({
    questionText: `${framing}\nYour exams: ${subjectNames.join(', ') || 'none'}.\nStudent question: ${message}`,
    studentAnswer: '',
    correctAnswer: '',
    type: 'hint',
  })
  if (!result.hint) {
    return NextResponse.json({ error: result.error ?? 'Could not get a tutor reply.' }, { status: 502 })
  }
  return NextResponse.json({ reply: result.hint })
}
