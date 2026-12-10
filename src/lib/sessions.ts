import type { Payload } from 'payload'
import { idOf, publicQuestionView } from './access-rules'
import { resolveImportanceDisplay } from './question-importance'
import { scheduleReview } from './review-schedule'

export interface SessionAnswer {
  questionId: string
  response: string
  responses?: string[]
  isCorrect: boolean
  marksAwarded: number
  maxMarks: number
  correctAnswer?: string
  correctAnswers?: string[]
  workedSolution?: string | null
  /** How many hints the student revealed before answering. */
  hintsUsed?: number
  perPart?: { isCorrect: boolean; marksAwarded: number; maxMarks: number; correctAnswer: string; workedSolution?: string | null }[]
}

export interface QuestionImage {
  url: string
  alt: string
}

/**
 * Normalize a question's attached media (depth-2 Payload docs, or
 * the already-flattened `{ url, alt }` shape) into the diagram list
 * the question screen renders. Entries without a usable URL are
 * dropped; Cloudinary URLs and local `/api/media/...` URLs pass
 * through unchanged.
 */
export function normalizeQuestionImages(images: unknown): QuestionImage[] {
  if (!Array.isArray(images)) return []
  const out: QuestionImage[] = []
  for (const img of images) {
    if (!img || typeof img !== 'object') continue
    const record = img as Record<string, unknown>
    const rawUrl =
      typeof record.cloudinarySecureUrl === 'string' && record.cloudinarySecureUrl
        ? record.cloudinarySecureUrl
        : typeof record.url === 'string'
          ? record.url
          : null
    if (!rawUrl) continue
    // Payload's local storage returns an absolute same-app URL
    // (http://localhost:3000/api/media/file/...) which next/image
    // rejects as an unconfigured host. Same-app media paths are
    // always safe to serve relatively; remote hosts (Cloudinary)
    // pass through untouched.
    out.push({ url: toRelativeMediaUrl(rawUrl), alt: typeof record.alt === 'string' ? record.alt : '' })
  }
  return out
}

/** Absolute same-app media URLs become relative paths; anything else passes through. */
export function toRelativeMediaUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.pathname.startsWith('/api/media/')) return `${parsed.pathname}${parsed.search}`
  } catch {
    // Not an absolute URL — already relative.
  }
  return url
}

export function parseSessionAnswers(raw: unknown): SessionAnswer[] {
  if (!Array.isArray(raw)) return []
  return raw as SessionAnswer[]
}

/** Strip answers/keys from a question for the student session view. */
export function publicSessionQuestion(question: any, opts: { timed: boolean }): any {
  const parts = Array.isArray(question.parts) ? question.parts : []
  const plain: Record<string, unknown> = {
    id: String(question.id),
    slug: question.slug,
    text: question.text,
    answerType: question.answerType,
    options: question.options ?? [],
    // Hints are disabled in timed mode: they never reach the browser.
    hints: opts.timed ? [] : (question.hints ?? []),
    marks: question.marks,
    difficulty: question.difficulty,
    commandWord: question.commandWord ?? null,
    skills: (question.skills ?? []).map((s: any) => (typeof s === 'object' ? s.skill : s)).filter(Boolean),
    estimatedMinutes: question.estimatedMinutes ?? null,
    // Importance marker only: the pastPaper link is staff-only and
    // is never part of this whitelist. The label keeps the human
    // flag ("Most important") distinct from the automatic signal
    // ("Frequently asked") — see src/lib/question-importance.ts.
    importance: resolveImportanceDisplay({
      isImportant: question.isImportant,
      yearsSeen: question.yearsSeen,
      timesSeen: question.timesSeen,
      importanceScore: question.importanceScore,
    }),
    topic: question.topic,
    subject: question.subject,
    images: (question.images ?? []).map((img: any) => ({
      url: img?.cloudinarySecureUrl ?? img?.url ?? null,
      alt: img?.alt ?? '',
    })),
    correctAnswer: question.correctAnswer,
    workedSolution: question.workedSolution,
    parts: parts.map((p: any) => ({
      label: p.label,
      text: p.text ?? null,
      answerType: p.answerType,
      options: p.options ?? [],
      hints: opts.timed ? [] : (p.hints ?? []),
      marks: p.marks ?? 1,
      correctAnswer: p.correctAnswer,
      workedSolution: p.workedSolution ?? null,
    })),
  }
  const stripped = publicQuestionView(plain, { role: 'student' }) as any
  // Parts carry their own keys; strip those too unless revealed.
  if (Array.isArray(stripped.parts)) {
    stripped.parts = stripped.parts.map((p: any) => {
      const copy = { ...p }
      delete copy.correctAnswer
      delete copy.workedSolution
      return copy
    })
  }
  return stripped
}

export function sessionTotalMarks(questions: any[]): number {
  return questions.reduce((total, q) => {
    if (Array.isArray(q.parts) && q.parts.length > 0) {
      return total + q.parts.reduce((n: number, p: any) => n + (p.marks ?? 1), 0)
    }
    return total + (q.marks ?? 1)
  }, 0)
}

export function masterySnapshot(performances: any[]): Record<string, { mastery: number | null; attemptCount: number; label: string }> {
  const snap: Record<string, { mastery: number | null; attemptCount: number; label: string }> = {}
  for (const p of performances) {
    const topicId = idOf(p.topic) ?? ''
    if (topicId) snap[topicId] = { mastery: p.mastery ?? null, attemptCount: p.attemptCount ?? 0, label: p.label ?? 'Insufficient data' }
  }
  return snap
}

/**
 * Upsert the spaced-review item for an answered question. Wrong
 * answers (including wrong reviews) go back to 1 day; correct
 * answers advance the interval. Never throws — review scheduling
 * must not fail an answer submission.
 */
export async function updateReviewItem(
  payload: Payload,
  studentId: string,
  questionId: string,
  isCorrect: boolean,
  now: Date = new Date(),
): Promise<void> {
  try {
    const existing: any = await payload.find({
      collection: 'reviewItems',
      where: { and: [{ student: { equals: studentId } }, { question: { equals: questionId } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const prevStep = existing.docs[0]?.intervalStep ?? 0
    const scheduled = scheduleReview({
      lastResult: isCorrect ? 'correct' : 'wrong',
      intervalStep: prevStep,
      from: now,
    })
    const data = {
      student: studentId,
      question: questionId,
      dueAt: scheduled.dueAt.toISOString(),
      intervalStep: scheduled.intervalStep,
      lastResult: isCorrect ? 'correct' : 'wrong',
      lastReviewedAt: now.toISOString(),
    }
    if (existing.docs[0]) {
      await payload.update({ collection: 'reviewItems', id: existing.docs[0].id, data, overrideAccess: true } as never)
    } else {
      await payload.create({ collection: 'reviewItems', data, overrideAccess: true } as never)
    }
  } catch (e) {
    console.warn('[review] Failed to update review item:', e instanceof Error ? e.message : e)
  }
}

export async function dueReviewCount(payload: Payload, studentId: string, now: Date = new Date()): Promise<number> {
  const res = await payload.find({
    collection: 'reviewItems',
    where: { and: [{ student: { equals: studentId } }, { dueAt: { less_than_equal: now.toISOString() } }] },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  return res.totalDocs
}
