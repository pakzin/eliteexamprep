import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { aiEnabled } from '@/lib/ai-gateway'
import { assignmentStatusForStudent } from '@/lib/assignments'
import { getLiveGrants } from '@/lib/grants'
import { computeMistakes } from '@/lib/mistakes'
import { recommendNextTopic } from '@/lib/session-builder'
import { dueReviewCount } from '@/lib/sessions'
import { buildTutorGuidance, type TutorAssignment } from '@/lib/tutor'
import { PageHeader } from '@/components/app/PageHeader'
import { TutorChat } from '@/components/TutorChat'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

/**
 * /app/tutor — the AI Tutor tab (student-facing only).
 *
 * The guidance panel is computed from the student's own data and
 * works with no AI key. The chat below it is wired to the server
 * AI gateway and honestly off until AI_API_KEY is configured.
 * Everything shown is scoped to the student's live grants: only
 * their institute's exams, subjects and topics.
 */
export default async function TutorPage() {
  const user = await getSessionUser()
  if (!user) return null
  const payload = await getPayloadClient()
  const grants = user.organizationId ? await getLiveGrants(payload, user.organizationId) : []
  if (grants.length === 0 || !user.organizationId) {
    return (
      <div className="max-w-xl rounded-xl border bg-card p-5">
        <h1 className="text-2xl font-bold">Your exam access has ended</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Your organization does not have live exam access right now. Your past attempts and progress are kept.
          Please contact your teacher to renew access.
        </p>
      </div>
    )
  }

  const examScope = grants
    .map((g) => [g.qualificationName, g.boardName, g.subjectName].filter(Boolean).join(' · '))
    .filter(Boolean)
  const scopeText = [...new Set(examScope)].join(', ')

  const [performance, dueReviews, activeSessions, attemptDocs, classes] = await Promise.all([
    payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: user.id } },
      limit: 50,
      depth: 1,
      overrideAccess: true,
    }),
    dueReviewCount(payload, user.id),
    payload.find({
      collection: 'practiceSessions',
      where: { and: [{ student: { equals: user.id } }, { status: { equals: 'active' } }] },
      sort: '-startedAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'attempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'classes',
      where: { and: [{ organization: { equals: user.organizationId } }, { students: { contains: user.id } }] },
      limit: 20,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  // Weakest topic: the dashboard's recommendation, reused as-is.
  const topicNames: Record<string, string> = {}
  const topicSubjects: Record<string, string> = {}
  const subjectNames = new Map<string, string>()
  for (const p of performance.docs as any[]) {
    const topicId = idOf(p.topic) ?? ''
    if (!topicId) continue
    topicNames[topicId] = typeof p.topic === 'object' ? (p.topic?.name ?? 'Topic') : 'Topic'
    const subjectId = idOf(p.topic?.subject) ?? ''
    topicSubjects[topicId] = subjectId
    if (subjectId && typeof p.topic?.subject === 'object' && p.topic.subject?.name) {
      subjectNames.set(subjectId, p.topic.subject.name)
    }
  }
  const recommendation = recommendNextTopic(
    (performance.docs as any[]).map((p) => ({
      topicId: idOf(p.topic) ?? '',
      mastery: p.mastery ?? null,
      attemptCount: p.attemptCount ?? 0,
    })),
    topicNames,
  )
  const weakestTopic = recommendation
    ? {
        topicId: recommendation.topicId,
        topicName: topicNames[recommendation.topicId] ?? 'this topic',
        subjectName: subjectNames.get(topicSubjects[recommendation.topicId] ?? ''),
        mastery: recommendation.mastery,
        attemptCount: recommendation.attemptCount,
      }
    : null

  // Unresolved mistakes, with topic names resolved from the questions.
  const mistakes = computeMistakes(
    (attemptDocs.docs as any[]).map((a) => ({
      questionId: idOf(a.question) ?? '',
      isCorrect: Boolean(a.isCorrect),
      attemptedAt: a.attemptedAt,
      response: a.response ?? '',
    })),
  ).filter((m) => !m.resolved)
  let mistakeTopicNames = new Map<string, string>()
  if (mistakes.length > 0) {
    const questions: any[] = (
      await payload.find({
        collection: 'questions',
        where: { id: { in: mistakes.map((m) => m.questionId) } },
        limit: 100,
        depth: 1,
        overrideAccess: true,
      })
    ).docs
    mistakeTopicNames = new Map(
      questions.map((q) => [String(q.id), typeof q.topic === 'object' ? (q.topic?.name ?? '') : '']),
    )
  }

  // Active assignments in the student's classes, excluding ones
  // already completed (status derivation reused from the dashboard).
  let assignments: TutorAssignment[] = []
  const classIds = (classes.docs as any[]).map((c) => String(c.id))
  if (classIds.length > 0) {
    const [assignmentDocs, sessions, quizAttempts, completions] = await Promise.all([
      payload.find({
        collection: 'assignments',
        where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
        sort: 'dueAt',
        limit: 20,
        depth: 1,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'practiceSessions',
        where: { student: { equals: user.id } },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'quizAttempts',
        where: { user: { equals: user.id } },
        limit: 200,
        depth: 0,
        sort: '-attemptedAt',
        overrideAccess: true,
      }),
      payload.find({
        collection: 'completions',
        where: { user: { equals: user.id } },
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
    ])
    assignments = (assignmentDocs.docs as any[])
      .map((a) => {
        const quizId = idOf(a.quiz)
        const studyId = idOf(a.studyItem)
        const st = assignmentStatusForStudent({
          assignment: { type: a.type, dueAt: a.dueAt },
          sessions: (sessions.docs as any[])
            .filter((x) => idOf(x.assignment) === String(a.id))
            .map((x) => ({ status: x.status, completedAt: x.completedAt ?? null, score: x.score ?? 0, maxScore: x.maxScore ?? 0 })),
          quizAttempts: (quizAttempts.docs as any[])
            .filter((x) => quizId && idOf(x.content) === quizId)
            .map((x) => ({ attemptedAt: x.attemptedAt, score: x.score, total: x.total })),
          completions: (completions.docs as any[])
            .filter((x) => studyId && idOf(x.content) === studyId)
            .map((x) => ({ completedAt: x.completedAt })),
        })
        return { a, st }
      })
      .filter(({ st }) => st.status !== 'completed')
      .map(({ a }) => ({
        title: a.title as string,
        type: a.type as TutorAssignment['type'],
        topicIds: Array.isArray(a.topics) ? a.topics.map((t: any) => idOf(t) ?? String(t)).filter(Boolean) : [],
        quizId: idOf(a.quiz),
        studyItemId: idOf(a.studyItem),
        dueAt: a.dueAt as string,
      }))
  }

  const activeSession = (activeSessions.docs as any[])[0]
  const guidance = buildTutorGuidance({
    weakestTopic,
    dueReviewCount: dueReviews,
    unresolvedMistakes: mistakes.map((m) => ({
      questionId: m.questionId,
      topicName: mistakeTopicNames.get(m.questionId) || undefined,
      correctAfterWrong: m.correctAfterWrong,
      totalAttempts: m.totalAttempts,
    })),
    assignments,
    activeSession: activeSession
      ? {
          id: String(activeSession.id),
          mode: activeSession.mode as 'practice' | 'timed' | 'review',
          currentIndex: activeSession.currentIndex ?? 0,
          total: Array.isArray(activeSession.questionIds) ? activeSession.questionIds.length : 0,
        }
      : null,
  })

  const firstName = user.name.split(' ')[0] ?? user.name

  return (
    <div>
      <PageHeader
        title={`Your tutor, ${firstName}`}
        description={
          scopeText
            ? `Personal preparation for ${scopeText}. Built from your own practice — weakest topics, due reviews, mistakes and assignments.`
            : 'Personal preparation, built from your own practice.'
        }
      />

      <section aria-label="What to do next" className="mt-6">
        <h2 className="text-lg font-semibold">What to do next</h2>
        <div className="mt-3 space-y-3">
          {guidance.map((item, i) => (
            <Card key={`${item.kind}-${i}`}>
              <CardContent className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {i === 0 ? 'Do this next: ' : ''}
                    {item.title}
                  </p>
                  <p className="text-sm text-muted-foreground">{item.reason}</p>
                </div>
                <Link href={item.href} className={cn(buttonVariants(), 'min-h-11 shrink-0')}>
                  Open
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="mt-6">
        <TutorChat configured={aiEnabled()} topicId={weakestTopic?.topicId} />
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        Exam dates and assigned work come from your institute. The tutor never sees answers to questions you have
        not attempted, and in quizzes it only ever gives small hints.
      </p>
    </div>
  )
}
