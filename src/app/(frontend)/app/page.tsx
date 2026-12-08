import Link from 'next/link'
import { ClipboardList, Flame, History } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { formatDate, formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { recommendNextTopic } from '@/lib/session-builder'
import { assignmentStatusForStudent } from '@/lib/assignments'
import { dueReviewCount } from '@/lib/sessions'
import { currentStreak } from '@/lib/streak'
import { PageHeader } from '@/components/app/PageHeader'
import { StatCard } from '@/components/app/StatCard'
import { TopicTile } from '@/components/app/TopicTile'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StartSessionButton } from '@/components/StartSessionButton'
import { cn } from '@/lib/utils'
import type { MasteryLabel } from '@/lib/mastery'

export const dynamic = 'force-dynamic'

export default async function StudentDashboard() {
  const user = await getSessionUser()
  if (!user) return null
  const payload = await getPayloadClient()

  const daysUntilExam = user.examDate
    ? Math.max(0, Math.ceil((new Date(user.examDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : null

  const performance: any[] = (
    await payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: user.id } },
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const subjects: any[] = (
    await payload.find({ collection: 'subjects', limit: 100, depth: 0, overrideAccess: true })
  ).docs
  const subjectNames = new Map(subjects.map((s) => [String(s.id), s.name as string]))

  // "What to practise next": lowest mastery, or the topic with too
  // little data. Topics come from topicPerformance rows (depth 1),
  // which carry the topic name and its subject.
  const topicNames: Record<string, string> = {}
  const topicSubjects: Record<string, string> = {}
  for (const p of performance) {
    const topicId = idOf(p.topic) ?? ''
    if (!topicId) continue
    topicNames[topicId] = typeof p.topic === 'object' ? (p.topic?.name ?? 'Topic') : 'Topic'
    topicSubjects[topicId] = idOf(p.topic?.subject) ?? ''
  }
  const recommendation = recommendNextTopic(
    performance.map((p) => ({
      topicId: idOf(p.topic) ?? '',
      mastery: p.mastery ?? null,
      attemptCount: p.attemptCount ?? 0,
    })),
    topicNames,
  )
  const dueReviews = await dueReviewCount(payload, user.id)
  const activeSessions: any[] = (
    await payload.find({
      collection: 'practiceSessions',
      where: { and: [{ student: { equals: user.id } }, { status: { equals: 'active' } }] },
      sort: '-startedAt',
      limit: 3,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const recentSessions: any[] = (
    await payload.find({
      collection: 'practiceSessions',
      where: { student: { equals: user.id } },
      sort: '-startedAt',
      limit: 5,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  // Streak: distinct practice days from attempts, quiz attempts and
  // completions (all "did practice today" signals).
  const [attemptStamps, quizStamps, completionStamps] = await Promise.all([
    payload.find({
      collection: 'attempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'quizAttempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'completions',
      where: { user: { equals: user.id } },
      sort: '-completedAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
  ])
  const streak = currentStreak([
    ...attemptStamps.docs.map((a: any) => a.attemptedAt),
    ...quizStamps.docs.map((a: any) => a.attemptedAt),
    ...completionStamps.docs.map((c: any) => c.completedAt),
  ])

  // Teacher-assigned StatCard: active assignments in the student's
  // classes, with the nearest due date.
  let assignedCount = 0
  let nearestDue: string | null = null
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
    if (classes.length > 0) {
      const classIds = classes.map((c) => String(c.id))
      const assignments: any[] = (
        await payload.find({
          collection: 'assignments',
          where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
          sort: 'dueAt',
          limit: 20,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
      assignedCount = assignments.length
      nearestDue = assignments[0]?.dueAt ?? null
    }
  }

  const heroSession = activeSessions[0]
  const firstName = user.name.split(' ')[0] ?? user.name

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={[
          user.organization?.name,
          daysUntilExam !== null
            ? `${daysUntilExam} days until your exam${user.examDate ? ` (${formatDate(user.examDate)})` : ''}`
            : 'Set your exam date in your profile to see a countdown.',
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      {/* Hero: continue the session in progress, else the recommended topic, else a first-step prompt. */}
      {heroSession ? (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent>
            <p className="text-sm font-medium">Continue your session</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {heroSession.mode === 'timed' ? 'Timed' : heroSession.mode === 'review' ? 'Review' : 'Practice'} session
              {typeof heroSession.subject === 'object' && heroSession.subject?.name ? ` · ${heroSession.subject.name}` : ''} ·
              question {(heroSession.currentIndex ?? 0) + 1} of{' '}
              {Array.isArray(heroSession.questionIds) ? heroSession.questionIds.length : '?'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={`/app/practice/session/${String(heroSession.id)}`}
                className={cn(buttonVariants(), 'min-h-11')}
              >
                Resume session
              </Link>
              <Link href="/app/practice/new" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
                Start a new session
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : recommendation && topicSubjects[recommendation.topicId] ? (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent>
            <p className="text-sm font-medium">What to practise next</p>
            <p className="mt-1 text-sm text-muted-foreground">{recommendation.reason}</p>
            <div className="mt-3">
              <Link
                href={`/app/practice/new?topics=${encodeURIComponent(recommendation.topicId)}`}
                className={cn(buttonVariants(), 'min-h-11')}
              >
                Start practising
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent>
            <p className="text-sm font-medium">Ready to start?</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Pick a subject and topics — questions are weighted towards your weakest areas.
            </p>
            <div className="mt-3">
              <Link href="/app/practice/new" className={cn(buttonVariants(), 'min-h-11')}>
                Start your first practice session
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <StatCard
          title="Reviews due"
          value={dueReviews}
          description={dueReviews === 0 ? 'Nothing due — spaced review keeps wrong answers fresh.' : 'Questions due for spaced review.'}
          icon={History}
          href="/app/practice/new"
        />
        <StatCard
          title="Assigned by your teacher"
          value={assignedCount}
          description={
            assignedCount === 0
              ? 'No active assignments right now.'
              : nearestDue
                ? `Nearest due ${formatDate(nearestDue)}.`
                : 'See the list below.'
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

      {user.organizationId ? <AssignedToYou userId={user.id} organizationId={user.organizationId} /> : null}

      <section className="mt-8" aria-label="Topic mastery">
        <h2 className="text-lg font-semibold">Topic mastery</h2>
        {performance.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={History}
              title="No attempts yet"
              description="Practise a question from the library and your mastery will appear here."
              actionLabel="Practise questions"
              actionHref="/app/library"
            />
          </div>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {performance.map((p) => {
              const topicId = idOf(p.topic) ?? ''
              const label = (p.label ?? 'Insufficient data') as MasteryLabel
              const attemptCount = p.attemptCount ?? 0
              return (
                <li key={String(p.id)}>
                  <TopicTile
                    topicId={topicId}
                    topicName={typeof p.topic === 'object' ? (p.topic?.name ?? 'Topic') : 'Topic'}
                    subjectName={subjectNames.get(idOf(p.topic?.subject) ?? '')}
                    label={label}
                    mastery={p.mastery ?? null}
                    attemptCount={attemptCount}
                    unlockText={
                      label === 'Insufficient data'
                        ? `Answer ${Math.max(0, 3 - attemptCount)} more to unlock mastery`
                        : undefined
                    }
                  />
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-label="Recent sessions">
        <h2 className="text-lg font-semibold">Your last sessions</h2>
        {recentSessions.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={History}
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
                          <Link
                            href={`/app/practice/session/${String(s.id)}`}
                            className={cn(buttonVariants({ size: 'sm' }))}
                          >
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
        <Link href="/app/library" className={cn(buttonVariants(), 'mt-4')}>
          Practise questions
        </Link>
      </section>
    </div>
  )
}

async function AssignedToYou({ userId, organizationId }: { userId: string; organizationId: string }) {
  const payload = await getPayloadClient()
  const classes: any[] = (
    await payload.find({
      collection: 'classes',
      where: { and: [{ organization: { equals: organizationId } }, { students: { contains: userId } }] },
      limit: 20,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  if (classes.length === 0) return null
  const classIds = classes.map((c) => String(c.id))
  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
      sort: 'dueAt',
      limit: 20,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  if (assignments.length === 0) return null
  const sessions: any[] = (
    await payload.find({
      collection: 'practiceSessions',
      where: { student: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const myQuizAttempts: any[] = (
    await payload.find({
      collection: 'quizAttempts',
      where: { user: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
      sort: '-attemptedAt',
    })
  ).docs
  const myCompletions: any[] = (
    await payload.find({
      collection: 'completions',
      where: { user: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const topics: any[] = (
    await payload.find({ collection: 'topics', limit: 500, depth: 1, overrideAccess: true })
  ).docs
  const topicSubject = new Map(topics.map((t) => [String(t.id), idOf(t.subject) ?? '']))

  const badgeVariant = (status: string): 'success' | 'destructive' | 'secondary' | 'outline' => {
    if (status === 'completed') return 'success'
    if (status === 'late') return 'destructive'
    if (status === 'in progress') return 'secondary'
    return 'outline'
  }

  return (
    <section className="mt-8" aria-label="Assigned to you">
      <h2 className="text-lg font-semibold">Assigned to you</h2>
      <ul className="mt-3 space-y-2">
        {assignments.map((a: any) => {
          const quizId = idOf(a.quiz)
          const studyId = idOf(a.studyItem)
          const st = assignmentStatusForStudent({
            assignment: { type: a.type, dueAt: a.dueAt },
            sessions: sessions
              .filter((x) => idOf(x.assignment) === String(a.id))
              .map((x) => ({ status: x.status, completedAt: x.completedAt ?? null, score: x.score ?? 0, maxScore: x.maxScore ?? 0 })),
            quizAttempts: myQuizAttempts
              .filter((x) => quizId && idOf(x.content) === quizId)
              .map((x) => ({ attemptedAt: x.attemptedAt, score: x.score, total: x.total })),
            completions: myCompletions
              .filter((x) => studyId && idOf(x.content) === studyId)
              .map((x) => ({ completedAt: x.completedAt })),
          })
          const topicIds = (a.topics ?? []).map((t: unknown) => idOf(t)).filter(Boolean) as string[]
          const subjectId = topicIds.length > 0 ? (topicSubject.get(topicIds[0]) ?? '') : ''
          const existingSession = sessions.find((x) => idOf(x.assignment) === String(a.id) && x.status === 'active')
          return (
            <li key={String(a.id)}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{a.title}</p>
                    <p className="text-muted-foreground text-sm">
                      Due {formatDate(a.dueAt)}
                      {st.scorePercent !== null ? ` · ${st.scorePercent}%` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={badgeVariant(st.status)}>{st.status}</Badge>
                    {a.type === 'topicPractice' && subjectId && topicIds.length > 0 ? (
                      existingSession ? (
                        <Link
                          href={`/app/practice/session/${String(existingSession.id)}`}
                          className={cn(buttonVariants({ size: 'sm' }))}
                        >
                          Continue
                        </Link>
                      ) : (
                        <StartSessionButton
                          subjectId={subjectId}
                          topicIds={topicIds}
                          length={a.questionCount ?? 10}
                          assignmentId={String(a.id)}
                          label="Start assignment"
                          size="sm"
                        />
                      )
                    ) : quizId || studyId ? (
                      <Link
                        href={`/app/study/${quizId ?? studyId}`}
                        className={cn(buttonVariants({ size: 'sm' }))}
                      >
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
  )
}
