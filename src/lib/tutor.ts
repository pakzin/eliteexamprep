/**
 * AI Tutor guidance — pure, unit-tested.
 *
 * Turns the student's own data (weakest topic, due reviews,
 * unresolved mistakes, assignments, an in-progress session) into
 * an ordered "do this next" list. Every reason is one plain
 * sentence grounded in the numbers passed in — nothing here
 * invents progress, and nothing here needs an LLM: the guidance
 * panel works with the AI chat switched off.
 *
 * Ordering: resume an in-progress session, then overdue
 * assignments, then due spaced reviews, then the weakest topic,
 * then unresolved mistakes, then the next assignment due. At
 * most five items, so the panel stays calm.
 */

import { formatDate } from './format-date'

export type TutorItemKind = 'resume' | 'assignment' | 'review' | 'weakTopic' | 'mistake' | 'start'

export interface TutorGuidanceItem {
  kind: TutorItemKind
  title: string
  reason: string
  href: string
}

export interface TutorWeakTopic {
  topicId: string
  topicName: string
  subjectName?: string
  mastery: number | null
  attemptCount: number
}

export interface TutorAssignment {
  title: string
  type: 'topicPractice' | 'quiz' | 'studyItem'
  topicIds?: string[]
  quizId?: string | null
  studyItemId?: string | null
  dueAt: string | Date
}

export interface TutorMistake {
  questionId: string
  topicName?: string
  correctAfterWrong: number
  totalAttempts: number
}

export interface TutorActiveSession {
  id: string
  mode: 'practice' | 'timed' | 'review'
  currentIndex: number
  total: number
}

export interface TutorGuidanceInput {
  weakestTopic: TutorWeakTopic | null
  dueReviewCount: number
  unresolvedMistakes: TutorMistake[]
  assignments: TutorAssignment[]
  activeSession?: TutorActiveSession | null
  now?: Date | string
}

/** Deep link for an assignment, from its target — no new routes. */
export function assignmentHref(assignment: Pick<TutorAssignment, 'type' | 'topicIds' | 'quizId' | 'studyItemId'>): string {
  if (assignment.type === 'topicPractice' && assignment.topicIds && assignment.topicIds.length > 0) {
    return `/app/practice/new?topics=${assignment.topicIds.map(encodeURIComponent).join(',')}`
  }
  if (assignment.type === 'quiz' && assignment.quizId) return `/app/study/${assignment.quizId}`
  if (assignment.type === 'studyItem' && assignment.studyItemId) return `/app/study/${assignment.studyItemId}`
  return '/app'
}

function masteryText(topic: TutorWeakTopic): string {
  if (topic.attemptCount < 3 || topic.mastery === null) {
    return `Only ${topic.attemptCount} of 3 attempts so far — the tutor needs a little more data.`
  }
  return `${Math.round(topic.mastery * 100)}% mastery over ${topic.attemptCount} attempts.`
}

export function buildTutorGuidance(input: TutorGuidanceInput): TutorGuidanceItem[] {
  const now = input.now ? new Date(input.now) : new Date()
  const items: TutorGuidanceItem[] = []

  if (input.activeSession) {
    const s = input.activeSession
    items.push({
      kind: 'resume',
      title: 'Continue your session',
      reason: `${s.mode === 'timed' ? 'Timed' : s.mode === 'review' ? 'Review' : 'Practice'} session, question ${s.currentIndex + 1} of ${s.total}.`,
      href: `/app/practice/session/${s.id}`,
    })
  }

  const sortedAssignments = [...input.assignments].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
  )
  const overdue = sortedAssignments.filter((a) => new Date(a.dueAt).getTime() < now.getTime())
  const upcoming = sortedAssignments.filter((a) => new Date(a.dueAt).getTime() >= now.getTime())

  for (const a of overdue) {
    items.push({
      kind: 'assignment',
      title: a.title,
      reason: `Overdue since ${formatDate(a.dueAt)} — do this first.`,
      href: assignmentHref(a),
    })
  }

  if (input.dueReviewCount > 0) {
    items.push({
      kind: 'review',
      title: 'Review what you got wrong',
      reason: `${input.dueReviewCount} review${input.dueReviewCount === 1 ? '' : 's'} due — spaced review keeps wrong answers fresh. Start a review session from the practice page.`,
      href: '/app/practice/new',
    })
  }

  if (input.weakestTopic) {
    const t = input.weakestTopic
    items.push({
      kind: 'weakTopic',
      title: `Practise ${t.topicName}`,
      reason: `Your weakest topic${t.subjectName ? ` in ${t.subjectName}` : ''}: ${masteryText(t)}`,
      href: `/app/practice/new?topics=${encodeURIComponent(t.topicId)}`,
    })
  }

  const unresolved = input.unresolvedMistakes[0]
  if (unresolved) {
    items.push({
      kind: 'mistake',
      title: unresolved.topicName ? `Fix your mistakes in ${unresolved.topicName}` : 'Fix your mistakes',
      reason:
        input.unresolvedMistakes.length === 1
          ? `1 question still to fix — answer it correctly twice to clear it.`
          : `${input.unresolvedMistakes.length} questions still to fix — answer each correctly twice to clear them.`,
      href: '/app/mistakes',
    })
  }

  for (const a of upcoming) {
    items.push({
      kind: 'assignment',
      title: a.title,
      reason: `Due ${formatDate(a.dueAt)}.`,
      href: assignmentHref(a),
    })
  }

  if (items.length === 0) {
    return [
      {
        kind: 'start',
        title: 'Start your first practice session',
        reason: 'No attempts yet — a short session gives the tutor something personal to work with.',
        href: '/app/practice/new',
      },
    ]
  }
  return items.slice(0, 5)
}

/**
 * Context rule for the tutor chat (see TUTOR_REQUIREMENTS.md §6).
 * Quiz context gets hints only — never a direct answer. Lecture /
 * notes context may be explained fully. The framing is labels
 * only: it never carries answers, keys, or worked solutions, and
 * the chat route never loads question data at all.
 */
export type TutorChatContextKind = 'quiz' | 'lecture' | 'notes' | 'general'

export function tutorChatFraming(kind: TutorChatContextKind, topicName?: string): string {
  const topic = topicName ? ` Topic: ${topicName}.` : ''
  if (kind === 'quiz') {
    return `Context: the student is working on a quiz.${topic} Give only a small hint that helps them take the next step. Never state or hint at the final answer, the correct option, or a worked solution.`
  }
  if (kind === 'lecture' || kind === 'notes') {
    return `Context: the student is studying teaching material (${kind}).${topic} Explain fully, with worked steps where they help. You may use the material itself; never invent exam questions or answers.`
  }
  return `Context: general preparation help.${topic} Explain clearly and point the student at the topic to practise next. Never state the answer to a quiz or practice question directly.`
}

/** Suggested prompts for the chat input — plain study questions, never answer requests. */
export const TUTOR_SUGGESTED_PROMPTS = [
  'What should I study next?',
  'Explain this topic in simple steps',
  'How do I get started with my weakest topic?',
] as const
