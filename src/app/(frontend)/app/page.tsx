import Link from 'next/link'
import { ClipboardList, Flame, History } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { formatDate, formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { recommendNextTopic } from '@/lib/session-builder'
import { assignmentStatusForStudent, type AssignmentStatus } from '@/lib/assignments'
import { dueReviewCount } from '@/lib/sessions'
import { currentStreak } from '@/lib/streak'
import { computeMistakes } from '@/lib/mistakes'
import { buildTutorGuidance, type TutorAssignment } from '@/lib/tutor'
import {
  isDueSoon,
  splitByDueDate,
  summarizeMasteryBySubject,
  todayHeroLine,
  withWeakestTopicNames,
} from '@/lib/today-summary'
import { PageHeader } from '@/components/app/PageHeader'
import { StatCard } from '@/components/app/StatCard'
import { EmptyState } from '@/components/app/States'
import { MasteryBadge } from '@/components/MasteryBadge'
import { EmptyStateArt, TodayHeroArt } from '@/components/SpotArt'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { StartSessionButton } from '@/components/StartSessionButton'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const HERO_ACTION_LABEL: Record<string, string> = {
  resume: 'Resume session',
  assignment: 'Open assignment',
  review: 'Start a review session',
  weakTopic: 'Start practising',
  mistake: 'Fix mistakes',
  start: 'Start your first session',
}

interface AssignedRow {
  id: string
  title: string
  type: 'topicPractice' | 'quiz' | 'studyItem'
  dueAt: string
  status: AssignmentStatus
  scorePercent: number | null
  topicIds: string[]
  subjectId: string
  quizId: string | null
  studyId: string | null
  existingSessionId: string | null
  questionCount: number
}

export default async function StudentDashboard() {
  const user = await getSessionUser()
  if (!user) return null
  const payload = await getPayloadClient()

  const daysUntilExam = user.examDate
    ? Math.max(0, Math.ceil((new Date(user.examDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : null

  const [performanceRes, subjectsRes, dueReviews, activeSessionsRes, recentSessionsRes, attemptStamps, quizStamps, completionStamps] =
    await Promise.all([
      payload.find({ collection: 'topicPerformance', where: { user: { equals: user.id } }, limit: 50, depth: 1, overrideAccess: true }),
      payload.find({ collection: 'subjects', limit: 100, depth: 0, overrideAccess: true }),
      dueReviewCount(payload, user.id),
      payload.find({
        collection: 'practiceSessions',
        where: { and: [{ student: { equals: user.id } }, { status: { equals: 'active' } }] },
        sort: '-startedAt',
        limit: 3,
        depth: 1,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'practiceSessions',
        where: { student: { equals: user.id } },
        sort: '-startedAt',
        limit: 3,
        depth: 1,
        overrideAccess: true,
      }),
      payload.find({ collection: 'attempts', where: { user: { equals: user.id } }, sort: '-attemptedAt', limit: 500, depth: 0, overrideAccess: true }),
      payload.find({ collection: 'quizAttempts', where: { user: { equals: user.id } }, sort: '-attemptedAt', limit: 200, depth: 0, overrideAccess: true }),
      payload.find({ collection: 'completions', where: { user: { equals: user.id } }, sort: '-completedAt', limit: 500, depth: 0, overrideAccess: true }),
    ])

  const performance = performanceRes.docs as any[]
  const activeSessions = activeSessionsRes.docs as any[]
  const recentSessions = recentSessionsRes.docs as any[]

  // Topic/subject names: subjects first (topic rows only carry a
  // subject id at depth 1), then anything the rows themselves name.
  const topicNames: Record<string, string> = {}
  const topicSubjects: Record<string, string> = {}
  const subjectNames = new Map<string, string>(
    (subjectsRes.docs as any[]).map((s) => [String(s.id), s.name as string]),
  )
  for (const p of performance) {
    const topicId = idOf(p.topic) ?? ''
    if (!topicId) continue
    topicNames[topicId] = typeof p.topic === 'object' ? (p.topic?.name ?? 'Topic') : 'Topic'
    const subjectId = idOf(p.topic?.subject) ?? ''
    topicSubjects[topicId] = subjectId
    if (subjectId && typeof p.topic?.subject === 'object' && p.topic.subject?.name && !subjectNames.has(subjectId)) {
      subjectNames.set(subjectId, p.topic.subject.name)
    }
  }
  const recommendation = recommendNextTopic(
    performance.map((p) => ({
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

  // Streak from real activity only — attempts, quiz attempts, completions.
  const streak = currentStreak([
    ...(attemptStamps.docs as any[]).map((a) => a.attemptedAt),
    ...(quizStamps.docs as any[]).map((a) => a.attemptedAt),
    ...(completionStamps.docs as any[]).map((c) => c.completedAt),
  ])

  // Assignments in the student's classes, with per-assignment status.
  let assignedRows: AssignedRow[] = []
  let tutorAssignments: TutorAssignment[] = []
  if (user.organizationId) {
    const classes: any[] = (
      await payload.find({
        collection: 'classes',
        where: { and: [{ organization: { equals: user.organizationId } }, { students: { contains: user.id } }] },
        limit: 20,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const classIds = classes.map((c) => String(c.id))
    if (classIds.length > 0) {
      const [assignmentDocs, sessions, quizAttempts, completions, topics] = await Promise.all([
        payload.find({
          collection: 'assignments',
          where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
          sort: 'dueAt',
          limit: 20,
          depth: 1,
          overrideAccess: true,
        }),
        payload.find({ collection: 'practiceSessions', where: { student: { equals: user.id } }, limit: 200, depth: 0, overrideAccess: true }),
        payload.find({ collection: 'quizAttempts', where: { user: { equals: user.id } }, limit: 200, depth: 0, sort: '-attemptedAt', overrideAccess: true }),
        payload.find({ collection: 'completions', where: { user: { equals: user.id } }, limit: 200, depth: 0, overrideAccess: true }),
        payload.find({ collection: 'topics', limit: 500, depth: 1, overrideAccess: true }),
      ])
      const topicSubject = new Map(
        (topics.docs as any[]).map((t) => [String(t.id), idOf(t.subject) ?? '']),
      )
      assignedRows = (assignmentDocs.docs as any[]).map((a) => {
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
        const topicIds = (a.topics ?? []).map((t: unknown) => idOf(t)).filter(Boolean) as string[]
        const existingSession = (sessions.docs as any[]).find(
          (x) => idOf(x.assignment) === String(a.id) && x.status === 'active',
        )
        return {
          id: String(a.id),
          title: a.title as string,
          type: a.type as AssignedRow['type'],
          dueAt: a.dueAt as string,
          status: st.status,
          scorePercent: st.scorePercent,
          topicIds,
          subjectId: topicIds.length > 0 ? (topicSubject.get(topicIds[0]) ?? '') : '',
          quizId,
          studyId,
          existingSessionId: existingSession ? String(existingSession.id) : null,
          questionCount: a.questionCount ?? 10,
        }
      })
      tutorAssignments = assignedRows
        .filter((r) => r.status !== 'completed')
        .map((r) => ({
          title: r.title,
          type: r.type,
          topicIds: r.topicIds,
          quizId: r.quizId,
          studyItemId: r.studyId,
          dueAt: r.dueAt,
        }))
    }
  }

  // Unresolved mistakes, for the "Up next" list (topic names omitted —
  // the guidance copy only needs the count).
  const unresolvedMistakes = computeMistakes(
    (attemptStamps.docs as any[]).map((a) => ({
      questionId: idOf(a.question) ?? '',
      isCorrect: Boolean(a.isCorrect),
      attemptedAt: a.attemptedAt,
      response: a.response ?? '',
    })),
  )
    .filter((m) => !m.resolved)
    .map((m) => ({
      questionId: m.questionId,
      correctAfterWrong: m.correctAfterWrong,
      totalAttempts: m.totalAttempts,
    }))

  const heroSession = activeSessions[0]
  const guidance = buildTutorGuidance({
    weakestTopic,
    dueReviewCount: dueReviews,
    unresolvedMistakes,
    assignments: tutorAssignments,
    activeSession: heroSession
      ? {
          id: String(heroSession.id),
          mode: heroSession.mode as 'practice' | 'timed' | 'review',
          currentIndex: heroSession.currentIndex ?? 0,
          total: Array.isArray(heroSession.questionIds) ? heroSession.questionIds.length : 0,
        }
      : null,
  })

  const dueSplit = splitByDueDate(tutorAssignments)
  const heroLine = todayHeroLine({
    dueReviews,
    overdueCount: dueSplit.overdue.length,
    dueSoonCount: dueSplit.dueSoon.length,
    streak,
  })
  const firstAction = guidance[0]
  const firstName = user.name.split(' ')[0] ?? user.name

  const masterySummaries = withWeakestTopicNames(
    summarizeMasteryBySubject(
      performance.map((p) => ({
        subjectId: idOf(p.topic?.subject) ?? '',
        subjectName: subjectNames.get(idOf(p.topic?.subject) ?? '') ?? 'Subject',
        topicId: idOf(p.topic) ?? '',
        mastery: p.mastery ?? null,
        attemptCount: p.attemptCount ?? 0,
      })),
    ),
    topicNames,
  )

  return (
    <div>
      <PageHeader
        title="Today"
        description={[
          formatDate(new Date()),
          user.organization?.name,
          daysUntilExam !== null
            ? `${daysUntilExam} days until your exam${user.examDate ? ` (${formatDate(user.examDate)})` : ''}`
            : 'Set your exam date in your profile to see a countdown.',
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      {/* Hero: greeting + the fastest way through today, with one clear action. */}
      <Card className="overflow-hidden rounded-2xl py-0">
        <CardContent className="flex items-center justify-between gap-4 px-6 py-6">
          <div className="min-w-0">
            <p className="text-2xl font-bold tracking-tight">Good to see you, {firstName}.</p>
            <p className="text-muted-foreground mt-1 text-sm">{heroLine}</p>
            {firstAction && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={firstAction.href}
                  className={cn(buttonVariants(), 'bg-brand text-brand-foreground hover:bg-brand/90 min-h-11')}
                >
                  {HERO_ACTION_LABEL[firstAction.kind] ?? 'Open'}
                </Link>
                <Link href="/app/study" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
                  Browse the library
                </Link>
              </div>
            )}
          </div>
          <div className="text-muted-foreground hidden shrink-0 sm:block [&_svg]:h-28 [&_svg]:w-auto" aria-hidden="true">
            <TodayHeroArt />
          </div>
        </CardContent>
      </Card>

      {/* Up next: the tutor's ordered list, grounded in real data. */}
      <section className="mt-8" aria-label="Up next">
        <h2 className="text-lg font-semibold">Up next</h2>
        <ul className="mt-3 space-y-2">
          {guidance.map((item, i) => (
            <li key={`${item.kind}-${i}`}>
              <Card>
                <CardContent className="flex flex-wrap items-center gap-3">
                  <span
                    className="bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tnum"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.title}</p>
                    <p className="text-muted-foreground text-sm">{item.reason}</p>
                  </div>
                  <Link href={item.href} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}>
                    Open
                  </Link>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <StatCard
          title="Reviews due"
          value={dueReviews}
          description={dueReviews === 0 ? 'Nothing due — spaced review keeps wrong answers fresh.' : 'Questions due for spaced review.'}
          icon={History}
          href="/app/practice/new"
        />
        <StatCard
          title="Assignments overdue"
          value={dueSplit.overdue.length}
          description={
            dueSplit.overdue.length === 0
              ? dueSplit.dueSoon.length > 0
                ? `${dueSplit.dueSoon.length} due in the next 3 days.`
                : 'Nothing overdue — nice work.'
              : 'Overdue assignments need you first.'
          }
          icon={ClipboardList}
        />
        <StatCard
          title="Day streak"
          value={`${streak} ${streak === 1 ? 'day' : 'days'}`}
          description={streak === 0 ? 'Practise today to start a streak.' : 'Days in a row with practice.'}
          icon={Flame}
        />
      </div>

      {assignedRows.length > 0 && (
        <section className="mt-8" aria-label="Assigned to you">
          <h2 className="text-lg font-semibold">Assigned to you</h2>
          <ul className="mt-3 space-y-2">
            {assignedRows.map((row) => {
              const badgeVariant = (status: AssignmentStatus): 'success' | 'destructive' | 'secondary' | 'outline' => {
                if (status === 'completed') return 'success'
                if (status === 'late') return 'destructive'
                if (status === 'in progress') return 'secondary'
                return 'outline'
              }
              const dueSoon = row.status !== 'completed' && row.status !== 'late' && isDueSoon(row.dueAt)
              return (
                <li key={row.id}>
                  <Card>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{row.title}</p>
                        <p className="text-muted-foreground text-sm">
                          Due {formatDate(row.dueAt)}
                          {row.scorePercent !== null ? ` · ${row.scorePercent}%` : ''}
                          {dueSoon && <span className="text-warning font-medium"> · Due soon</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={badgeVariant(row.status)}>{row.status}</Badge>
                        {row.type === 'topicPractice' && row.subjectId && row.topicIds.length > 0 ? (
                          row.existingSessionId ? (
                            <Link
                              href={`/app/practice/session/${row.existingSessionId}`}
                              className={cn(buttonVariants({ size: 'sm' }))}
                            >
                              Continue
                            </Link>
                          ) : (
                            <StartSessionButton
                              subjectId={row.subjectId}
                              topicIds={row.topicIds}
                              length={row.questionCount}
                              assignmentId={row.id}
                              label="Start assignment"
                              size="sm"
                            />
                          )
                        ) : row.quizId || row.studyId ? (
                          <Link href={`/app/study/${row.quizId ?? row.studyId}`} className={cn(buttonVariants({ size: 'sm' }))}>
                            Open study item
                          </Link>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-label="Mastery by subject">
        <h2 className="text-lg font-semibold">How you're doing</h2>
        {masterySummaries.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              art={<EmptyStateArt />}
              title="No practice yet"
              description="Your progress by subject will show up here once you've answered a few questions. A short session is all it takes."
              actionLabel="Practise questions"
              actionHref="/app/library"
            />
          </div>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {masterySummaries.map((s) => (
              <li key={s.subjectId}>
                <Card className="h-full gap-3 py-5">
                  <CardContent className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-base font-semibold">{s.subjectName}</p>
                      <MasteryBadge label={s.label} />
                    </div>
                    {s.averageMastery !== null ? (
                      <>
                        <p className="text-2xl font-bold tracking-tight tnum">{Math.round(s.averageMastery * 100)}%</p>
                        <Progress value={Math.round(s.averageMastery * 100)} aria-label={`${s.subjectName} average mastery`} />
                      </>
                    ) : (
                      <p className="text-muted-foreground text-sm">Not enough data yet — keep practising.</p>
                    )}
                    <p className="text-muted-foreground text-xs tnum">
                      {s.topicCount} topic{s.topicCount === 1 ? '' : 's'} · {s.totalAttempts} attempt
                      {s.totalAttempts === 1 ? '' : 's'}
                      {s.weakestTopicName ? ` · weakest: ${s.weakestTopicName}` : ''}
                    </p>
                    {s.weakestTopicId && (
                      <div className="mt-auto">
                        <Link
                          href={`/app/practice/new?topics=${encodeURIComponent(s.weakestTopicId)}`}
                          className="text-sm font-medium underline underline-offset-2"
                        >
                          Practise {s.weakestTopicName ?? 'weakest topic'}
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-label="Recent sessions">
        <h2 className="text-lg font-semibold">Recent sessions</h2>
        {recentSessions.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              art={<EmptyStateArt />}
              title="No sessions yet"
              description="Your recent practice sessions will show up here once you start one."
              actionLabel="Start a practice session"
              actionHref="/app/practice/new"
            />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {recentSessions.map((s: any) => {
              const total = Array.isArray(s.questionIds) ? s.questionIds.length : 0
              const done = s.status === 'completed'
              return (
                <li key={String(s.id)}>
                  <Card>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {s.mode === 'timed' ? 'Timed' : s.mode === 'review' ? 'Review' : 'Practice'} session
                          {typeof s.subject === 'object' && s.subject?.name ? ` · ${s.subject.name}` : ''}
                        </p>
                        <p className="text-muted-foreground text-sm tnum">
                          {formatDateTime(s.startedAt)}
                          {done && s.maxScore > 0 ? ` · ${s.score ?? 0} / ${s.maxScore} marks` : ''}
                          {!done ? ` · question ${(s.currentIndex ?? 0) + 1} of ${total}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={done ? 'success' : 'secondary'}>{done ? 'Completed' : 'In progress'}</Badge>
                        {done ? (
                          <Link
                            href={`/app/practice/session/${String(s.id)}/summary`}
                            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                          >
                            See summary
                          </Link>
                        ) : (
                          <Link href={`/app/practice/session/${String(s.id)}`} className={cn(buttonVariants({ size: 'sm' }))}>
                            Resume
                          </Link>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
