import type { Payload } from 'payload'
import { calculateMastery } from './mastery'

/**
 * Learning Record Service (spec §6). Every attempt goes through here:
 * save the attempt (deduplicated on clientAttemptId), then recalculate
 * the student's recency-weighted mastery for the question's topic and
 * upsert it into `topicPerformance`. History is never deleted when
 * access expires — only the question-read rule changes.
 */
export interface RecordAttemptInput {
  userId: string
  questionId: string
  topicId: string
  response: string
  isCorrect: boolean
  source?: string
  clientAttemptId: string
  attemptedAt?: Date
}

export async function recalculateTopicPerformance(
  payload: Payload,
  userId: string,
  topicId: string,
) {
  // Fetch the user's attempts (question populated) and filter to this
  // topic in code: relationship-dot queries are not portable across
  // Payload adapters, and a student's attempt history is small.
  const scoped = await payload.find({
    collection: 'attempts',
    where: { user: { equals: userId } },
    sort: '-attemptedAt',
    limit: 1000,
    depth: 1,
  })
  const scored = scoped.docs
    .filter((d: any) => {
      const topic = d.question?.topic
      const topicIdValue = typeof topic === 'object' ? topic?.id : topic
      return String(topicIdValue) === String(topicId)
    })
    .map((d: any) => ({
      isCorrect: Boolean(d.isCorrect),
      attemptedAt: d.attemptedAt,
    }))
  const { mastery, attemptCount, label } = calculateMastery(scored)
  const existing = await payload.find({
    collection: 'topicPerformance',
    where: { and: [{ user: { equals: userId } }, { topic: { equals: topicId } }] },
    limit: 1,
    depth: 0,
  })
  const data = { user: userId, topic: topicId, mastery: mastery ?? 0, attemptCount, label }
  if (existing.docs[0]) {
    await payload.update({ collection: 'topicPerformance', id: existing.docs[0].id, data })
  } else {
    await payload.create({ collection: 'topicPerformance', data })
  }
  return { mastery, attemptCount, label }
}

export async function recordAttempt(payload: Payload, input: RecordAttemptInput) {
  const existing = await payload.find({
    collection: 'attempts',
    where: { clientAttemptId: { equals: input.clientAttemptId } },
    limit: 1,
    depth: 0,
  })
  if (existing.docs[0]) {
    // Idempotent replay: the same clientAttemptId never double-counts.
    return { attempt: existing.docs[0], duplicate: true }
  }
  const attempt = await payload.create({
    collection: 'attempts',
    data: {
      clientAttemptId: input.clientAttemptId,
      user: input.userId,
      question: input.questionId,
      response: input.response,
      isCorrect: input.isCorrect,
      source: (input.source ?? 'practice') as 'practice' | 'library' | 'revision',
      attemptedAt: (input.attemptedAt ?? new Date()).toISOString(),
    },
  })
  const performance = await recalculateTopicPerformance(payload, input.userId, input.topicId)
  return { attempt, duplicate: false, performance }
}
